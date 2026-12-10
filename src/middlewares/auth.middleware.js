import jwt from "jsonwebtoken"
import { AppError } from "../shared/errors/app-error.js";
import { env } from "../config/env.js";
import { getAuthenticatedUser } from "../modules/auth/auth.service.js";
import { userIdFromSubject } from "../helper/jwt.helper.js";

export async function protect(req, res, next) {
    const token = req.cookies?.accessToken;
    if (!token) {
        throw new AppError('You are not logged in. Please login to get access.', {
            statusCode: 401,
            code: 'UNAUTHORIZED',
        });
    }

    let decoded;
    try {
        decoded = jwt.verify(token, env.JWT_ACCESS_SECRET);
    } catch {
        throw new AppError('Invalid or expired access token.', {
            statusCode: 401,
            code: 'INVALID_ACCESS_TOKEN',
        });
    }

    const userId = typeof decoded === 'string' ? null : userIdFromSubject(decoded.sub);
    const sessionId = typeof decoded === 'string' ? null : decoded.sid;
    if (!userId || typeof sessionId !== 'string' || decoded.type !== 'access') {
        throw new AppError('Invalid access token.', {
            statusCode: 401,
            code: 'INVALID_ACCESS_TOKEN',
        });
    }

    const user = await getAuthenticatedUser(userId, sessionId);
    if (!user) {
        throw new AppError('User not found or account not available.', {
            statusCode: 401,
            code: 'UNAUTHORIZED',
        });
    }

    req.user = user;
    return next();
}
