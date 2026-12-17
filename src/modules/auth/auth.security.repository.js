import { prisma } from '../../database/prisma.js';

async function writeSecurityLog(data) {
    try {
        await prisma.accountSecurityLog.create({ data });
    } catch (error) {
        console.warn('Could not save security event:', error?.code ?? 'UNKNOWN_ERROR');
    }
}

export function logOtpSent({ userId, requestIp }) {
    return writeSecurityLog({
        userId,
        eventType: 'OTP_SENT',
        description: 'OTP request accepted for delivery',
        ipAddress: requestIp,
    });
}

export function logOtpVerificationFailed({ userId, requestIp }) {
    return writeSecurityLog({
        userId,
        eventType: 'OTP_VERIFICATION_FAILED',
        description: 'OTP verification failed',
        ipAddress: requestIp,
    });
}

export async function recordOtpVerificationFailure(challengeId, maxAttempts) {
    const where = {
        id: challengeId,
        status: 'PENDING',
        expiresAt: { gt: new Date() },
        attemptCount: { lt: maxAttempts },
    };
    const update = await prisma.authOtpChallenge.updateMany({
        where,
        data: { attemptCount: { increment: 1 } },
    });

    if (!update.count) return null;

    const challenge = await prisma.authOtpChallenge.findUnique({
        where: { id: challengeId },
        select: { attemptCount: true },
    });

    if (challenge.attemptCount >= maxAttempts) {
        await prisma.authOtpChallenge.updateMany({
            where: { ...where, attemptCount: { gte: maxAttempts } },
            data: { status: 'EXPIRED' },
        });
    }

    return challenge.attemptCount;
}

export function logSessionRevoked({ userId, requestIp, description = 'Session revoked' }) {
    return writeSecurityLog({
        userId,
        eventType: 'SESSION_REVOKED',
        description,
        ipAddress: requestIp,
    });
}
