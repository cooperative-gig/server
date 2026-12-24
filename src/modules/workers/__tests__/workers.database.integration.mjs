import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { prisma } from '../../../database/prisma.js';
import { findWorkers } from '../workers.repository.js';

const rollbackToken = new Error('Intentional fixture rollback');
const suffix = randomBytes(5).toString('hex');
const phoneNumbers = Array.from({ length: 5 }, (_, index) => {
    const digits = Array.from(randomBytes(9), (value) => String(value % 10)).join('');
    return `+919${digits}${index}`;
});

const cooperativeId = randomUUID();
const otherCooperativeId = randomUUID();
const missingCooperativeId = randomUUID();
const serviceA = randomUUID();
const serviceB = randomUUID();

async function addWorker(tx, { fullName, phoneNumber, accountStatus, cooperativeId: workerCooperativeId,
    serviceId, profileStatus, isAvailable, joiningDate }) {
    const user = await tx.user.create({
        data: { phoneNumber, accountStatus },
        select: { id: true },
    });
    return tx.worker.create({
        data: {
            userId: user.id,
            cooperativeId: workerCooperativeId,
            serviceId,
            fullName,
            joiningDate: new Date(`${joiningDate}T00:00:00.000Z`),
            profileStatus,
            isAvailable,
            requestedAt: new Date(),
        },
        select: { id: true, fullName: true, userId: true },
    });
}

async function main() {
    let fixturesRolledBack = false;
    try {
        try {
            await prisma.$transaction(async (tx) => {
                const first = await addWorker(tx, {
                    fullName: `Ramesh%_\\Worker-${suffix}`,
                    phoneNumber: phoneNumbers[0],
                    accountStatus: 'ACTIVE',
                    cooperativeId,
                    serviceId: serviceA,
                    profileStatus: 'APPROVED',
                    isAvailable: false,
                    joiningDate: '2026-12-17',
                });
                const second = await addWorker(tx, {
                    fullName: `Amit-${suffix}`,
                    phoneNumber: phoneNumbers[1],
                    accountStatus: 'SUSPENDED',
                    cooperativeId,
                    serviceId: serviceA,
                    profileStatus: 'PENDING',
                    isAvailable: false,
                    joiningDate: '2026-12-18',
                });
                const third = await addWorker(tx, {
                    fullName: `Ramesh Helper-${suffix}`,
                    phoneNumber: phoneNumbers[2],
                    accountStatus: 'ACTIVE',
                    cooperativeId,
                    serviceId: serviceB,
                    profileStatus: 'APPROVED',
                    isAvailable: true,
                    joiningDate: '2026-12-19',
                });
                const fourth = await addWorker(tx, {
                    fullName: `Zed-${suffix}`,
                    phoneNumber: phoneNumbers[3],
                    accountStatus: 'ACTIVE',
                    cooperativeId,
                    serviceId: serviceA,
                    profileStatus: 'APPROVED',
                    isAvailable: true,
                    joiningDate: '2026-12-19',
                });
                await addWorker(tx, {
                    fullName: `Ramesh Outside-${suffix}`,
                    phoneNumber: phoneNumbers[4],
                    accountStatus: 'ACTIVE',
                    cooperativeId: otherCooperativeId,
                    serviceId: serviceA,
                    profileStatus: 'APPROVED',
                    isAvailable: false,
                    joiningDate: '2026-12-20',
                });

                const scoped = await findWorkers({ cooperativeId, skip: 0, take: 20 }, tx);
                assert.equal(scoped.total, 4, 'cooperative scope excludes the other cooperative');
                assert.equal(scoped.workers.length, 4);

                const byService = await findWorkers({ cooperativeId, serviceId: serviceB, skip: 0, take: 20 }, tx);
                assert.deepEqual(byService.workers.map((worker) => worker.id), [third.id]);

                const byStatusAndAvailability = await findWorkers({
                    cooperativeId,
                    accountStatus: 'ACTIVE',
                    isAvailable: false,
                    skip: 0,
                    take: 20,
                }, tx);
                assert.deepEqual(byStatusAndAvailability.workers.map((worker) => worker.id), [first.id]);

                const byProfileStatus = await findWorkers({ cooperativeId, profileStatus: 'PENDING', skip: 0, take: 20 }, tx);
                assert.deepEqual(byProfileStatus.workers.map((worker) => worker.id), [second.id]);

                const byCaseInsensitiveName = await findWorkers({ cooperativeId, search: 'rAmEsH', skip: 0, take: 20 }, tx);
                assert.deepEqual(byCaseInsensitiveName.workers.map((worker) => worker.id), [third.id, first.id]);

                const byPhoneSubstring = await findWorkers({
                    cooperativeId,
                    search: phoneNumbers[0].slice(-5),
                    skip: 0,
                    take: 20,
                }, tx);
                assert.deepEqual(byPhoneSubstring.workers.map((worker) => worker.id), [first.id]);

                const byLiteralWildcards = await findWorkers({ cooperativeId, search: '%_\\', skip: 0, take: 20 }, tx);
                assert.deepEqual(byLiteralWildcards.workers.map((worker) => worker.id), [first.id]);

                const tiedIds = [third.id, fourth.id].sort();
                const firstPage = await findWorkers({ cooperativeId, skip: 0, take: 1 }, tx);
                assert.deepEqual(firstPage.workers.map((worker) => worker.id), [tiedIds[0]]);
                assert.equal(firstPage.total, 4);
                const secondPage = await findWorkers({ cooperativeId, skip: 1, take: 1 }, tx);
                assert.deepEqual(secondPage.workers.map((worker) => worker.id), [tiedIds[1]]);

                const empty = await findWorkers({ cooperativeId: missingCooperativeId, skip: 0, take: 20 }, tx);
                assert.deepEqual(empty, { workers: [], total: 0 });

                throw rollbackToken;
            }, { timeout: 60_000 });
        } catch (error) {
            if (error !== rollbackToken) throw error;
            fixturesRolledBack = true;
        }

        assert.equal(fixturesRolledBack, true, 'fixture transaction must abort and roll back');
        const remainingUsers = await prisma.user.count({ where: { phoneNumber: { in: phoneNumbers } } });
        assert.equal(remainingUsers, 0, 'no integration fixture users may remain in the shared database');
        process.stdout.write('Worker listing PostgreSQL integration checks passed; transaction fixtures rolled back.\n');
    } finally {
        await prisma.$disconnect();
    }
}

await main();
