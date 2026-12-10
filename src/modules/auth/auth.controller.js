import { accessCookieOptions, refreshCookieOptions } from "../../config/cors.js";
import { sendSuccess } from "../../shared/utils/response.js";
import {
    refreshToken as refreshTokenService,
    requestOtp as requestOtpService,
    verifyOtp as verifyOtpService,
    logout as logoutService,
} from "./auth.service.js";

export async function requestOtp(req, res) {
    const message = await requestOtpService({
        ...req.validated.body,
        requestIp: req.ip,
    });

    return sendSuccess(res, { code: 'OTP_SENT', message, statusCode: 202 });
}

export async function verifyOtp(req, res) {
    const result = await verifyOtpService({
        ...req.validated.body,
        requestIp: req.ip,
    });

    res.cookie("accessToken", result.accessToken, accessCookieOptions);
    res.cookie("refreshToken", result.refreshToken, refreshCookieOptions);

    return sendSuccess(res, {
        code: 'OTP_VERIFIED',
        message: result.message,
        data: {
            user: result.user,
            roles: result.roles,
        },
    });
}

export function getMe(req, res) {
    return sendSuccess(res, {
        code: 'USER_FETCHED',
        message: 'User details fetched successfully.',
        data: { user: req.user },
    });
}

export async function refreshToken(req, res) {
    const result = await refreshTokenService({
        refreshToken: req.cookies?.refreshToken,
        requestIp: req.ip,
    });

    res.cookie("accessToken", result.accessToken, accessCookieOptions);
    res.cookie("refreshToken", result.refreshToken, refreshCookieOptions);

    return sendSuccess(res, {
        code: 'SESSION_REFRESHED',
        message: 'Session refreshed successfully.',
        data: { user: result.user },
    });
}

export async function logout(req, res) {
    await logoutService({
        refreshToken: req.cookies?.refreshToken,
        requestIp: req.ip,
    });

    res.clearCookie('accessToken', accessCookieOptions);
    res.clearCookie('refreshToken', refreshCookieOptions);

    return sendSuccess(res, {
        code: 'LOGGED_OUT',
        message: 'Logged out successfully.',
    });
}
