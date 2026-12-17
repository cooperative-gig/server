import jwt from "jsonwebtoken";
import { randomUUID } from 'node:crypto';
import { env } from '../../config/env.js';
import { generateTokenPair, userIdFromSubject } from '../../helper/jwt.helper.js';
import { generateOtp, hashOtp, verifyOtpHash } from '../../helper/otp.helper.js';
import { AppError } from '../../shared/errors/app-error.js';
import { hashToken } from "../../shared/utils/hash.utils.js";
import { sendSMS } from '../notifications/sms/sms.service.js';

import {
    completeOtpVerification,
    createOtpChallenge,
    findLatestPendingOtpChallenge,
    findUserByPhoneNumber,
    findOrCreateUser as findOrCreateUserRecord,
    ensureUserRole as ensureUserRoleRecord,
    updateOtpChallengeStatus,
} from './auth.repository.js';

export function findOrCreateUser({ phoneNumber, tx }) {
    return findOrCreateUserRecord({ phoneNumber, tx });
}

export function ensureUserRole({ userId, roleName, assignedBy, tx }) {
    return ensureUserRoleRecord({ userId, roleName, assignedBy, tx });
}
import {
    findActiveAuthSession,
    findActiveSessionUser,
    revokeAuthSession,
    rotateAuthSession,
    startAuthSession,
} from './auth.session.repository.js';
import {
    logOtpSent,
    logOtpVerificationFailed,
    logSessionRevoked,
    recordOtpVerificationFailure,
} from './auth.security.repository.js';

function seconds(value, settingName) {
    const match = /^(\d+)(s|m|h)?$/.exec(String(value ?? ''));
    if (!match) {
        throw new AppError(`${settingName} must be a number of seconds, minutes, or hours.`, {
            statusCode: 500,
            code: 'INVALID_OTP_CONFIGURATION',
            expose: false,
        });
    }

    const amount = Number(match[1]);
    const multiplier = { s: 1, m: 60, h: 3600 }[match[2] || 's'];
    return amount * multiplier;
}

function maxOtpAttempts() {
    const maxAttempts = Number(env.OTP_MAX_ATTEMPTS || 5);
    if (!Number.isInteger(maxAttempts) || maxAttempts < 1) {
        throw new AppError('OTP_MAX_ATTEMPTS must be a positive whole number.', {
            statusCode: 500,
            code: 'INVALID_OTP_CONFIGURATION',
            expose: false,
        });
    }
    return maxAttempts;
}

export async function requestOtp({ phoneNumber, requestIp }) {
    const cooldownSeconds = seconds(env.OTP_RESEND_COOLDOWN, 'OTP_RESEND_COOLDOWN');
    const existingChallenge = await findLatestPendingOtpChallenge(phoneNumber);

    if (existingChallenge) {
        const elapsedSeconds = (Date.now() - existingChallenge.createdAt.getTime()) / 1000;
        if (elapsedSeconds < cooldownSeconds) {
            const retryAfter = Math.ceil(cooldownSeconds - elapsedSeconds);
            throw new AppError(`Please wait ${retryAfter} seconds before requesting another code.`, {
                statusCode: 429,
                code: 'OTP_RESEND_TOO_SOON',
                details: { retryAfterSeconds: retryAfter },
            });
        }
    }

    const user = await findUserByPhoneNumber(phoneNumber);

    const otp = generateOtp();

    const expiresInSeconds = seconds(env.OTP_EXPIRES_IN, 'OTP_EXPIRES_IN');
    const challenge = await createOtpChallenge({
        userId: user?.id ?? null,
        phoneNumber,
        otpHash: hashOtp(otp),
        expiresAt: new Date(Date.now() + expiresInSeconds * 1000),
    });

    try {
        await sendSMS({
            to: phoneNumber,
            content: `OTP: ${otp}`,
        });
    } catch (error) {
        console.error('OTP SMS failed:', error?.code ?? 'UNKNOWN_SMS_ERROR');
        await updateOtpChallengeStatus(challenge.id, 'EXPIRED');
        throw new AppError('We could not send the verification code. Please try again later.', {
            statusCode: error?.statusCode ?? 503,
            code: error?.code ?? 'OTP_DELIVERY_FAILED',
        });
    }
    await logOtpSent({ userId: user?.id ?? null, requestIp });

    return 'If this number can receive messages, a verification code has been sent.';
}

export async function verifyOtp({ phoneNumber, otp, requestIp }) {
    const maxAttempts = maxOtpAttempts();

    const existingChallenge = await findLatestPendingOtpChallenge(phoneNumber);
    if (!existingChallenge) {
        const user = await findUserByPhoneNumber(phoneNumber);
        await logOtpVerificationFailed({ userId: user?.id ?? null, requestIp });

        throw new AppError('Invalid or expired OTP.', {
            statusCode: 400,
            code: 'INVALID_OR_EXPIRED_OTP',
        });
    }

    if (!verifyOtpHash(otp, existingChallenge.otpHash)) {
        await recordOtpVerificationFailure(existingChallenge.id, maxAttempts);
        await logOtpVerificationFailed({
            userId: existingChallenge.userId,
            requestIp,
        });
        throw new AppError('Invalid or expired OTP.', {
            statusCode: 400,
            code: 'INVALID_OR_EXPIRED_OTP',
        });
    }

    const result = await completeOtpVerification({
        challengeId: existingChallenge.id,
        phoneNumber,
        maxAttempts,
    });

    if (result?.accountUnavailable) {
        throw new AppError('This account is not active.', {
            statusCode: 403,
            code: 'ACCOUNT_UNAVAILABLE',
        });
    }

    if (!result) {
        throw new AppError('Invalid or expired OTP.', {
            statusCode: 400,
            code: 'INVALID_OR_EXPIRED_OTP',
        });
    }

    const userId = result.user.id;
    const sessionId = randomUUID();
    const { accessToken, refreshToken } = generateTokenPair(userId, sessionId);
    const decoded = jwt.decode(refreshToken);
    const refreshTokenHash = hashToken(refreshToken);

    const { replacedSession } = await startAuthSession({
        sessionId,
        userId,
        refreshTokenHash,
        expiresAt: new Date(decoded.exp * 1000),
    });

    if (replacedSession) {
        await logSessionRevoked({
            userId,
            requestIp,
            description: 'Previous session replaced by a new login',
        });
    }

    return {
        message: 'Phone number verified successfully.',
        user: result.user,
        roles: result.roles,
        accessToken,
        refreshToken
    };
}

export async function getAuthenticatedUser(userId, sessionId) {
    const session = await findActiveSessionUser({ userId, sessionId });
    return session?.user ?? null;
}

export async function refreshToken({ refreshToken: currentRefreshToken, requestIp }) {
    if (!currentRefreshToken) {
        throw new AppError("Refresh token is missing. Please login again.", {
            statusCode: 401,
            code: "REFRESH_TOKEN_MISSING"
        });
    }

    let decoded;
    try {
        decoded = jwt.verify(currentRefreshToken, env.JWT_REFRESH_SECRET);
    } catch (error) {
        throw new AppError("Refresh token is invalid or expired. Please login again.",
            {
                statusCode: 401,
                code: "INVALID_REFRESH_TOKEN"
            }
        );
    }


    const userId = typeof decoded === 'string' ? null : userIdFromSubject(decoded.sub);
    const sessionId = typeof decoded === 'string' ? null : decoded.sid;
    if (!userId || typeof sessionId !== 'string' || decoded.type !== 'refresh') {
        throw new AppError("Invalid refresh token.", {
            statusCode: 401,
            code: "INVALID_REFRESH_TOKEN",
        });
    }

    const oldTokenHash = hashToken(currentRefreshToken);
    const session = await findActiveAuthSession({
        userId,
        sessionId,
        refreshTokenHash: oldTokenHash
    });

    if (!session) {
        throw new AppError("Session is invalid or has been revoked. Please login again.", {
            statusCode: 401,
            code: "INVALID_SESSION",
        })
    }
    const { accessToken, refreshToken: newRefreshToken } = generateTokenPair(userId, session.id)

    const newDecoded = jwt.decode(newRefreshToken);
    if (!newDecoded || typeof newDecoded === 'string' || !newDecoded.exp) {
        throw new AppError("Could not generate a valid refresh token.", {
            statusCode: 500,
            code: "TOKEN_GENERATION_FAILED",
        });
    }

    const newRefreshTokenHash = hashToken(newRefreshToken);
    const rotation = await rotateAuthSession({
        userId,
        sessionId: session.id,
        oldRefreshTokenHash: oldTokenHash,
        newRefreshTokenHash,
        expiresAt: new Date(newDecoded.exp * 1000),
    });

    if (!rotation.rotated) {
        throw new AppError("Session has already been used or revoked. Please login again.", {
            statusCode: 401,
            code: "SESSION_ROTATION_FAILED",
        });
    }

    if (rotation.revokedOtherSessions > 0) {
        await logSessionRevoked({
            userId,
            requestIp,
            description: 'Other sessions revoked during refresh',
        });
    }

    return {
        accessToken,
        refreshToken: newRefreshToken,
        user: session.user,
    }
}

export async function logout({ refreshToken, requestIp }) {
    if (!refreshToken) return;

    const session = await revokeAuthSession(hashToken(refreshToken));
    if (session) {
        await logSessionRevoked({ userId: session.userId, requestIp });
    }
}
