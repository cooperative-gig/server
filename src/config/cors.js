import { env } from "./env.js";

function toMilliseconds(value) {
    const match = /^(\d+)(s|m|h|d)$/.exec(value);

    if (!match) {
        throw new Error(`Invalid token expiry: ${value}`);
    }

    const multipliers = {
        s: 1000,
        m: 60 * 1000,
        h: 60 * 60 * 1000,
        d: 24 * 60 * 60 * 1000,
    };

    return Number(match[1]) * multipliers[match[2]];
}

export const corsOption = {
    origin: env.CLIENT_URL,
    credentials: true,
};

export const accessCookieOptions = {
    httpOnly: true,
    secure: env.NODE_ENV === "production",
    sameSite: env.NODE_ENV === "production" ? "none" : "lax",
    path: "/",
    maxAge: toMilliseconds(env.JWT_ACCESS_EXPIRES_IN),
};

export const refreshCookieOptions = {
    ...accessCookieOptions,
    maxAge: toMilliseconds(env.JWT_REFRESH_EXPIRES_IN),
};
