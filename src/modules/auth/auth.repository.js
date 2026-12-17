import { prisma } from '../../database/prisma.js';

export function findLatestPendingOtpChallenge(phoneNumber) {
    return prisma.authOtpChallenge.findFirst({
        where: {
            phoneNumber,
            status: 'PENDING',
            expiresAt: { gt: new Date() },
        },
        orderBy: { createdAt: 'desc' },
    });
}

export function findUserByPhoneNumber(phoneNumber) {
    return prisma.user.findUnique({
        where: { phoneNumber },
        select: { id: true },
    });
}

// Internal registration contracts. Callers pass their transaction client so
// account and feature-profile writes can commit or roll back together.
export function findOrCreateUser({ phoneNumber, tx }) {
    if (!tx) throw new TypeError('A transaction client is required to provision a registration User.');
    return tx.user.createMany({
        data: [{ phoneNumber }],
        skipDuplicates: true,
    }).then(() => tx.user.findUnique({
        where: { phoneNumber },
        select: { id: true, phoneNumber: true, accountStatus: true, phoneVerifiedAt: true },
    }));
}

export async function ensureUserRole({ userId, roleName, assignedBy, tx }) {
    if (!tx) throw new TypeError('A transaction client is required to assign a registration role.');
    // Serialize assignments for this user/role pair; the schema has no partial
    // unique constraint for active assignments.
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`${userId}:${roleName}`}, 0))`;
    const role = await tx.role.findUnique({ where: { name: roleName }, select: { id: true } });
    if (!role) return null;

    const active = await tx.userRole.findFirst({
        where: { userId, roleId: role.id, revokedAt: null },
        select: { id: true },
    });
    if (active) return active;

    return tx.userRole.create({
        data: { userId, roleId: role.id, assignedBy },
        select: { id: true },
    });
}

export function createOtpChallenge({ userId, phoneNumber, otpHash, expiresAt }) {
    return prisma.$transaction(async (tx) => {
        await tx.authOtpChallenge.updateMany({
            where: { phoneNumber, status: 'PENDING' },
            data: { status: 'EXPIRED' },
        });

        return tx.authOtpChallenge.create({
            data: { userId, phoneNumber, otpHash, expiresAt },
        });
    });
}

export function updateOtpChallengeStatus(challengeId, status) {
    return prisma.authOtpChallenge.update({
        where: { id: challengeId },
        data: { status },
    });
}

export function completeOtpVerification({ challengeId, phoneNumber, maxAttempts }) {
    return prisma.$transaction(async (tx) => {
        const now = new Date();
        let user = await tx.user.findUnique({
            where: { phoneNumber },
            select: {
                id: true,
                phoneNumber: true,
                phoneVerifiedAt: true,
                accountStatus: true,
            },
        });

        if (user && user.accountStatus !== 'ACTIVE') {
            await tx.authOtpChallenge.updateMany({
                where: {
                    id: challengeId,
                    phoneNumber,
                    status: 'PENDING',
                    expiresAt: { gt: now },
                },
                data: { status: 'EXPIRED' },
            });
            return { accountUnavailable: true };
        }

        const challengeUpdate = await tx.authOtpChallenge.updateMany({
            where: {
                id: challengeId,
                phoneNumber,
                status: 'PENDING',
                expiresAt: { gt: now },
                attemptCount: { lt: maxAttempts },
            },
            data: {
                status: 'VERIFIED',
                verifiedAt: now,
                consumedAt: now,
            },
        });

        if (challengeUpdate.count !== 1) return null;

        if (user) {
            user = await tx.user.update({
                where: { id: user.id },
                data: { phoneVerifiedAt: user.phoneVerifiedAt ?? now },
                select: { id: true, phoneNumber: true, accountStatus: true },
            });
        } else {
            const customerRole = await tx.role.findUnique({
                where: { name: 'CUSTOMER' },
                select: { id: true },
            });

            if (!customerRole) {
                throw new Error('CUSTOMER role is missing. Run the role seed first.');
            }

            user = await tx.user.create({
                data: { phoneNumber, phoneVerifiedAt: now },
                select: { id: true, phoneNumber: true, accountStatus: true },
            });

            await tx.userRole.create({
                data: { userId: user.id, roleId: customerRole.id },
            });
        }

        await tx.authOtpChallenge.update({
            where: { id: challengeId },
            data: { userId: user.id },
        });

        const assignments = await tx.userRole.findMany({
            where: { userId: user.id, revokedAt: null },
            select: { role: { select: { name: true } } },
        });

        return {
            user,
            roles: assignments.map(({ role }) => role.name),
        };
    });
}
