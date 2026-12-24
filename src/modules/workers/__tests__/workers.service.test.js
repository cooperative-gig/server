import test from 'node:test';
import assert from 'node:assert/strict';
import { prisma } from '../../../database/prisma.js';
import { AppError } from '../../../shared/errors/app-error.js';
import { listWorkers, registerWorker } from '../workers.service.js';

const input = {
    cooperativeId: '550e8400-e29b-41d4-a716-446655440000',
    serviceId: '550e8400-e29b-41d4-a716-446655440001',
    fullName: 'Test Worker',
    phoneNumber: '+919876543210',
    actorId: '550e8400-e29b-41d4-a716-446655440099',
};

function makeFixture(t, options = {}) {
    const events = [];
    const roleAssignments = [...(options.roleAssignments ?? [])];
    const user = options.user ?? {
        id: '550e8400-e29b-41d4-a716-446655440010',
        phoneNumber: input.phoneNumber,
        accountStatus: 'ACTIVE',
        phoneVerifiedAt: null,
    };
    const tx = {
        user: {
            createMany: async (args) => {
                events.push(['user.createMany', args]);
                if (options.provisionError) throw options.provisionError;
                return { count: options.userAlreadyExists ? 0 : 1 };
            },
            findUnique: async (args) => {
                events.push(['user.findUnique', args]);
                return user;
            },
        },
        $queryRaw: async (strings, ...values) => {
            events.push(['lock', strings.join('?'), values]);
            return [];
        },
        role: {
            findUnique: async (args) => {
                events.push(['role.findUnique', args]);
                return options.roleMissing ? null : { id: 'role-worker' };
            },
        },
        userRole: {
            findFirst: async (args) => {
                events.push(['userRole.findFirst', args]);
                return options.activeWorkerRole ? { id: 'active-worker-role' } : null;
            },
            create: async (args) => {
                events.push(['userRole.create', args]);
                roleAssignments.push({ ...args.data, revokedAt: null });
                return { id: 'new-worker-role' };
            },
        },
        worker: {
            findUnique: async (args) => {
                events.push(['worker.findUnique', args]);
                return options.existingWorker ? { id: 'existing-worker' } : null;
            },
            create: async ({ data }) => {
                events.push(['worker.create', data]);
                if (options.createError) throw options.createError;
                return { id: 'worker-id', ...data };
            },
        },
    };
    let rolledBack = false;
    let transactionCallCount = 0;
    const originalTransaction = prisma['$' + 'transaction'];
    prisma['$' + 'transaction'] = async (callback) => {
        transactionCallCount += 1;
        const assignmentsBefore = roleAssignments.map((assignment) => ({ ...assignment }));
        try {
            return await callback(tx);
        } catch (error) {
            roleAssignments.splice(0, roleAssignments.length, ...assignmentsBefore);
            rolledBack = true;
            throw error;
        }
    };
    t.after(() => { prisma['$' + 'transaction'] = originalTransaction; });
    const transaction = { mock: { callCount: () => transactionCallCount } };
    return { events, roleAssignments, user, tx, transaction, wasRolledBack: () => rolledBack };
}

test('registers a new User and creates the expected Worker profile in one transaction', async (t) => {
    const fixture = makeFixture(t);
    t.after(() => t.mock.restoreAll());

    const worker = await registerWorker(input);

    assert.equal(worker.id, 'worker-id');
    assert.equal(fixture.transaction.mock.callCount(), 1);
    assert.deepEqual(fixture.events.find(([name]) => name === 'user.createMany')[1], {
        data: [{ phoneNumber: input.phoneNumber }],
        skipDuplicates: true,
    });
    assert.equal(fixture.events.find(([name]) => name === 'user.findUnique')[1].where.phoneNumber, input.phoneNumber);
    assert.equal(fixture.events.find(([name]) => name === 'user.findUnique')[1].select.phoneVerifiedAt, true);
    assert.equal(fixture.events.find(([name]) => name === 'user.findUnique')[1].select.accountStatus, true);
    assert.equal(fixture.user.phoneVerifiedAt, null);
    const assignment = fixture.events.find(([name]) => name === 'userRole.create')[1].data;
    assert.deepEqual(assignment, {
        userId: '550e8400-e29b-41d4-a716-446655440010',
        roleId: 'role-worker',
        assignedBy: input.actorId,
    });
    const profile = fixture.events.find(([name]) => name === 'worker.create')[1];
    assert.equal(profile.userId, '550e8400-e29b-41d4-a716-446655440010');
    assert.equal(profile.cooperativeId, input.cooperativeId);
    assert.equal(profile.serviceId, input.serviceId);
    assert.equal(profile.fullName, input.fullName);
    assert.equal(profile.profileStatus, 'APPROVED');
    assert.equal(profile.isAvailable, false);
    assert.equal(profile.availabilityStartTime, null);
    assert.equal(profile.availabilityEndTime, null);
    assert.equal(profile.rejectionReason, null);
    assert.equal(profile.reviewedBy, input.actorId);
    assert.ok(profile.joiningDate instanceof Date);
    assert.equal(profile.joiningDate.getTime(), profile.requestedAt.getTime());
    assert.equal(profile.reviewedAt.getTime(), profile.requestedAt.getTime());
    assert.equal(fixture.events.find(([name]) => name === 'lock')[2][0], '550e8400-e29b-41d4-a716-446655440010:WORKER');
});

test('reuses an existing customer, preserves phone verification and other roles, and avoids duplicate active WORKER role', async (t) => {
    const verifiedAt = new Date('2025-01-01T00:00:00Z');
    const existingRoleAssignments = [
        { roleName: 'CUSTOMER', revokedAt: null },
        { roleName: 'DISTRICT_ADMIN', revokedAt: null },
    ];
    const fixture = makeFixture(t, {
        user: { id: 'existing-user', phoneNumber: input.phoneNumber, accountStatus: 'ACTIVE', phoneVerifiedAt: verifiedAt },
        activeWorkerRole: true,
        userAlreadyExists: true,
        roleAssignments: existingRoleAssignments,
    });
    t.after(() => t.mock.restoreAll());

    await registerWorker(input);

    assert.equal(fixture.events.some(([name]) => name === 'userRole.create'), false);
    assert.equal(fixture.events.some(([name]) => name === 'user.createMany'), true);
    assert.deepEqual(fixture.events.find(([name]) => name === 'user.findUnique')[1].where, { phoneNumber: input.phoneNumber });
    assert.equal(fixture.events.find(([name]) => name === 'worker.create')[1].userId, 'existing-user');
    assert.deepEqual(fixture.roleAssignments, existingRoleAssignments);
    assert.equal(fixture.events.find(([name]) => name === 'worker.create')[1].reviewedBy, input.actorId);
});

test('re-registering an existing Worker is a conflict, regardless of cooperative', async (t) => {
    const fixture = makeFixture(t, { existingWorker: true });
    t.after(() => t.mock.restoreAll());

    await assert.rejects(registerWorker({ ...input, cooperativeId: '550e8400-e29b-41d4-a716-446655440088' }), (error) => {
        assert.ok(error instanceof AppError);
        assert.equal(error.statusCode, 409);
        assert.equal(error.code, 'WORKER_ALREADY_EXISTS');
        return true;
    });
    assert.equal(fixture.events.some(([name]) => name === 'userRole.create' || name === 'worker.create'), false);
    assert.equal(fixture.wasRolledBack(), true);
});

for (const accountStatus of ['SUSPENDED', 'DISABLED']) {
    test(`rejects ${accountStatus.toLowerCase()} target accounts without role/profile writes`, async (t) => {
        const fixture = makeFixture(t, { user: { id: 'blocked-user', accountStatus, phoneVerifiedAt: null } });
        t.after(() => t.mock.restoreAll());

        await assert.rejects(registerWorker(input), (error) => error.code === 'ACCOUNT_UNAVAILABLE' && error.statusCode === 403);
        assert.equal(fixture.events.some(([name]) => name === 'userRole.create' || name === 'worker.create'), false);
    });
}

test('fails safely when the seeded WORKER role is missing', async (t) => {
    const fixture = makeFixture(t, { roleMissing: true });
    t.after(() => t.mock.restoreAll());

    await assert.rejects(registerWorker(input), (error) => error.code === 'ROLE_CONFIGURATION_ERROR' && error.statusCode === 500);
    assert.equal(fixture.events.some(([name]) => name === 'userRole.create' || name === 'worker.create'), false);
    assert.equal(fixture.wasRolledBack(), true);
});

test('maps Prisma 7 PostgreSQL adapter Worker constraint metadata to duplicate profile', async (t) => {
    const error = Object.assign(new Error('Unique constraint failed'), {
        code: 'P2002',
        meta: { driverAdapterError: { cause: { constraint: { index: 'workers_userId_key' } } } },
    });
    const fixture = makeFixture(t, { createError: error });
    t.after(() => t.mock.restoreAll());

    await assert.rejects(registerWorker(input), (actual) => actual.code === 'WORKER_ALREADY_EXISTS' && actual.statusCode === 409);
    assert.equal(fixture.wasRolledBack(), true);
});

test('Worker creation failure propagates and models rollback of the earlier role write', async (t) => {
    const createError = new Error('worker storage failed');
    const fixture = makeFixture(t, { createError });

    await assert.rejects(registerWorker(input), (error) => error === createError);
    assert.equal(fixture.wasRolledBack(), true);
    assert.deepEqual(fixture.roleAssignments, []);
});

test('does not misreport unrelated unique or unexpected database errors', async (t) => {
    const unrelated = Object.assign(new Error('different unique constraint'), {
        code: 'P2002',
        meta: { driverAdapterError: { cause: { constraint: { index: 'workers_pkey' } } } },
    });
    const fixture = makeFixture(t, { createError: unrelated });
    t.after(() => t.mock.restoreAll());
    await assert.rejects(registerWorker(input), (error) => error === unrelated);

    t.mock.restoreAll();
    const unexpected = new Error('database unavailable');
    const nextFixture = makeFixture(t, { createError: unexpected });
    await assert.rejects(registerWorker(input), (error) => error === unexpected);
    assert.equal(nextFixture.wasRolledBack(), true);
});

test('does not translate User phone constraint failures into duplicate Worker errors', async (t) => {
    const phoneConflict = Object.assign(new Error('User phone unique constraint'), {
        code: 'P2002',
        meta: { driverAdapterError: { cause: { constraint: { index: 'users_phone_number_key' } } } },
    });
    const fixture = makeFixture(t, { provisionError: phoneConflict });

    await assert.rejects(registerWorker(input), (error) => error === phoneConflict);
    assert.equal(fixture.events.some(([name]) => name === 'worker.create'), false);
});

test('retains revoked WORKER assignment history and creates a new active assignment', async (t) => {
    const revokedAssignment = { roleName: 'WORKER', revokedAt: new Date('2024-01-01T00:00:00Z') };
    const fixture = makeFixture(t, { roleAssignments: [revokedAssignment] });
    t.after(() => t.mock.restoreAll());

    await registerWorker(input);

    const activeLookup = fixture.events.find(([name]) => name === 'userRole.findFirst')[1];
    assert.deepEqual(activeLookup.where, {
        userId: '550e8400-e29b-41d4-a716-446655440010',
        roleId: 'role-worker',
        revokedAt: null,
    });
    assert.ok(fixture.events.some(([name]) => name === 'userRole.create'));
    assert.deepEqual(fixture.roleAssignments[0], revokedAssignment);
    assert.equal(fixture.roleAssignments[1].revokedAt, null);
    assert.match(fixture.events.find(([name]) => name === 'lock')[1], /pg_advisory_xact_lock\(hashtextextended\(\?, 0\)\)/);
});

const listFilters = {
    cooperativeId: '550e8400-e29b-41d4-a716-446655440000',
    serviceId: '550e8400-e29b-41d4-a716-446655440001',
    search: 'Ramesh',
    profileStatus: 'APPROVED',
    accountStatus: 'ACTIVE',
    isAvailable: false,
    page: 2,
    limit: 10,
};

function stubWorkerListing(result) {
    const calls = [];
    const repository = {
        findWorkers: async (query) => {
            calls.push(query);
            if (result instanceof Error) throw result;
            return result;
        },
    };
    return { calls, repository };
}

test('lists workers with calculated offset and explicit response mapping', async (t) => {
    const joiningDate = new Date('2026-12-17T00:00:00.000Z');
    const { calls, repository } = stubWorkerListing({
        workers: [{
            id: 'worker-1',
            userId: 'user-1',
            cooperativeId: listFilters.cooperativeId,
            serviceId: listFilters.serviceId,
            fullName: 'Ramesh Worker',
            profileStatus: 'APPROVED',
            isAvailable: false,
            joiningDate,
            user: { phoneNumber: '+919876543210', accountStatus: 'ACTIVE' },
            rejectionReason: 'must not be exposed',
        }],
        total: 21,
    });

    const result = await listWorkers(listFilters, repository);

    assert.deepEqual(calls, [{ ...listFilters, skip: 10, take: 10 }]);
    assert.deepEqual(result, {
        data: [{
            id: 'worker-1',
            userId: 'user-1',
            cooperativeId: listFilters.cooperativeId,
            serviceId: listFilters.serviceId,
            fullName: 'Ramesh Worker',
            phoneNumber: '+919876543210',
            profileStatus: 'APPROVED',
            accountStatus: 'ACTIVE',
            isAvailable: false,
            joiningDate: '2026-12-17',
        }],
        meta: { page: 2, limit: 10, total: 21, totalPages: 3 },
    });
});

test('returns a successful empty page with zero total pages', async (t) => {
    const { calls, repository } = stubWorkerListing({ workers: [], total: 0 });
    const result = await listWorkers({ cooperativeId: listFilters.cooperativeId, page: 1, limit: 20 }, repository);

    assert.deepEqual(calls, [{ cooperativeId: listFilters.cooperativeId, page: 1, limit: 20, skip: 0, take: 20 }]);
    assert.deepEqual(result, { data: [], meta: { page: 1, limit: 20, total: 0, totalPages: 0 } });
});

test('propagates unexpected listing repository errors', async (t) => {
    const failure = new Error('database unavailable');
    const { repository } = stubWorkerListing(failure);

    await assert.rejects(listWorkers({ cooperativeId: listFilters.cooperativeId, page: 1, limit: 20 }, repository),
        (error) => error === failure);
});
