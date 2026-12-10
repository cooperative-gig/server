import { prisma } from '../../database/prisma.js';

export function startAuthSession({ sessionId, userId, refreshTokenHash, expiresAt }) {
    return prisma.$transaction(async (tx) => {
        const now = new Date();
        const previousSession = await tx.authSession.findFirst({
            where: { userId, revokedAt: null, expiresAt: { gt: now } },
            select: { id: true },
        });

        await tx.authSession.updateMany({
            where: { userId, revokedAt: null },
            data: { revokedAt: now },
        });

        const session = await tx.authSession.create({
            data: {
                id: sessionId,
                userId,
                refreshTokenHash,
                expiresAt,
                lastUsedAt: now,
            },
        });

        return { session, replacedSession: Boolean(previousSession) };
    });
}

export function findActiveAuthSession({ userId, sessionId, refreshTokenHash }) {
    return prisma.authSession.findFirst({
        where: {
            userId,
            id: sessionId,
            refreshTokenHash,
            revokedAt: null,
            expiresAt: { gt: new Date() },
            user: { accountStatus: 'ACTIVE' },
        },
        include: {
            user: {
                select: { id: true, phoneNumber: true, accountStatus: true },
            },
        },
    });
}

export function findActiveSessionUser({ userId, sessionId }) {
    return prisma.authSession.findFirst({
        where: {
            id: sessionId,
            userId,
            revokedAt: null,
            expiresAt: { gt: new Date() },
            user: { accountStatus: 'ACTIVE' },
        },
        select: {
            user: {
                select: { id: true, phoneNumber: true, accountStatus: true },
            },
        },
    });
}

export function rotateAuthSession({
    userId,
    sessionId,
    oldRefreshTokenHash,
    newRefreshTokenHash,
    expiresAt,
}) {
    return prisma.$transaction(async (tx) => {
        const now = new Date();
        const updated = await tx.authSession.updateMany({
            where: {
                id: sessionId,
                userId,
                refreshTokenHash: oldRefreshTokenHash,
                revokedAt: null,
                expiresAt: { gt: now },
            },
            data: { refreshTokenHash: newRefreshTokenHash, expiresAt, lastUsedAt: now },
        });

        if (updated.count !== 1) return { rotated: false, revokedOtherSessions: 0 };

        const revokedOtherSessions = await tx.authSession.updateMany({
            where: { userId, id: { not: sessionId }, revokedAt: null },
            data: { revokedAt: now },
        });

        return { rotated: true, revokedOtherSessions: revokedOtherSessions.count };
    });
}

export async function revokeAuthSession(refreshTokenHash) {
    const session = await prisma.authSession.findFirst({
        where: { refreshTokenHash, revokedAt: null },
        select: { userId: true },
    });
    if (!session) return null;

    const result = await prisma.authSession.updateMany({
        where: { refreshTokenHash, revokedAt: null },
        data: { revokedAt: new Date() },
    });

    return result.count === 1 ? session : null;
}
