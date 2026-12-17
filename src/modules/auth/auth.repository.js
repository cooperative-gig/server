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
