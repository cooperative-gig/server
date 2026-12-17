import { prisma } from '../../database/prisma.js';
import { AppError } from '../../shared/errors/app-error.js';
import { ensureUserRole, findOrCreateUser } from '../auth/auth.service.js';
import * as workerRepository from './workers.repository.js';

const duplicateWorkerError = () => new AppError(
    'A worker with this phone number already exists.',
    { statusCode: 409, code: 'WORKER_ALREADY_EXISTS' },
);

function isWorkerUserIdConflict(error) {
    if (error?.code !== 'P2002') return false;

    const target = error.meta?.target;
    if (target === 'userId' || target === 'user_id' || target === 'workers_userId_key' ||
        (Array.isArray(target) && target.some((field) => field === 'userId' || field === 'user_id'))) {
        return true;
    }

    // Prisma 7's PostgreSQL adapter may omit meta.target and expose the exact
    // database constraint under driverAdapterError instead.
    const constraintName = error.meta?.driverAdapterError?.cause?.constraint?.index;
    return constraintName === 'workers_userId_key';
}

/** Internal use until cooperative-scoped HTTP authorization is available. */
export async function registerWorker({ cooperativeId, serviceId, fullName, phoneNumber, actorId }) {
    return prisma.$transaction(async (tx) => {
        const user = await findOrCreateUser({ phoneNumber, tx });

        if (user.accountStatus !== 'ACTIVE') {
            throw new AppError('This account is not active.', {
                statusCode: 403,
                code: 'ACCOUNT_UNAVAILABLE',
            });
        }

        if (await workerRepository.findWorkerByUserId(user.id, tx)) {
            throw duplicateWorkerError();
        }

        const assignment = await ensureUserRole({
            userId: user.id,
            roleName: 'WORKER',
            assignedBy: actorId,
            tx,
        });
        if (!assignment) {
            throw new AppError('The WORKER role is not configured.', {
                statusCode: 500,
                code: 'ROLE_CONFIGURATION_ERROR',
                expose: false,
            });
        }

        const now = new Date();
        try {
            return await workerRepository.createWorker({
                userId: user.id,
                cooperativeId,
                serviceId,
                fullName,
                joiningDate: now,
                profileStatus: 'APPROVED',
                isAvailable: false,
                requestedAt: now,
                availabilityStartTime: null,
                availabilityEndTime: null,
                rejectionReason: null,
                reviewedBy: actorId,
                reviewedAt: now,
            }, tx);
        } catch (error) {
            // Worker.userId is uniquely constrained. Do not reinterpret a
            // collision on any unrelated unique key as a worker duplicate.
            if (isWorkerUserIdConflict(error)) {
                throw duplicateWorkerError();
            }
            throw error;
        }
    });
}
