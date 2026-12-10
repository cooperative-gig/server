import jwt from "jsonwebtoken";
import { randomUUID } from 'node:crypto';
import { env } from "../config/env.js";

export function userIdFromSubject(subject) {
    if (typeof subject === 'string') return subject;
    if (subject && typeof subject.id === 'string') return subject.id;
    return null;
}

export const generateTokenPair = (userId, sessionId) => {
    const subject = userIdFromSubject(userId);
    if (!subject || typeof sessionId !== 'string') {
        throw new TypeError('A user ID and session ID are required to create tokens.');
    }

    const accessToken = jwt.sign(
        {
            sub: subject,
            sid: sessionId,
            jti: randomUUID(),
            type: "access",
        },
        env.JWT_ACCESS_SECRET,
        {
            expiresIn: env.JWT_ACCESS_EXPIRES_IN,
        }
    );

    const refreshToken = jwt.sign(
        {
            sub: subject,
            sid: sessionId,
            jti: randomUUID(),
            type: "refresh",
        },
        env.JWT_REFRESH_SECRET,
        {
            expiresIn: env.JWT_REFRESH_EXPIRES_IN,
        }
    );

    return { accessToken, refreshToken };
};
