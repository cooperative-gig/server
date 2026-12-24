import test from 'node:test';
import assert from 'node:assert/strict';
import { findWorkers } from '../workers.repository.js';

const cooperativeId = '550e8400-e29b-41d4-a716-446655440000';

function makeDb() {
    const calls = [];
    return {
        calls,
        worker: {
            findMany: async (args) => {
                calls.push(['findMany', args]);
                return [{ id: 'worker-1' }];
            },
            count: async (args) => {
                calls.push(['count', args]);
                return 4;
            },
        },
    };
}

test('lists and counts workers with the same cooperative-scoped filters', async () => {
    const db = makeDb();
    const result = await findWorkers({
        cooperativeId,
        serviceId: '550e8400-e29b-41d4-a716-446655440001',
        profileStatus: 'PENDING',
        isAvailable: false,
        skip: 20,
        take: 10,
    }, db);

    assert.deepEqual(result, { workers: [{ id: 'worker-1' }], total: 4 });
    const listArgs = db.calls.find(([name]) => name === 'findMany')[1];
    const countArgs = db.calls.find(([name]) => name === 'count')[1];
    assert.deepEqual(listArgs.where, {
        cooperativeId,
        serviceId: '550e8400-e29b-41d4-a716-446655440001',
        profileStatus: 'PENDING',
        isAvailable: false,
    });
    assert.deepEqual(countArgs.where, listArgs.where);
    assert.equal(listArgs.skip, 20);
    assert.equal(listArgs.take, 10);
    assert.equal(Object.hasOwn(countArgs, 'skip'), false);
    assert.equal(Object.hasOwn(countArgs, 'take'), false);
});

test('searches name and related phone using OR beneath cooperative scope', async () => {
    const db = makeDb();
    await findWorkers({ cooperativeId, search: '100%_\\test', accountStatus: 'SUSPENDED' }, db);
    const where = db.calls.find(([name]) => name === 'findMany')[1].where;

    assert.equal(where.cooperativeId, cooperativeId);
    assert.deepEqual(where.OR, [
        { fullName: { contains: '100\\%\\_\\\\test', mode: 'insensitive' } },
        { user: { phoneNumber: { contains: '100\\%\\_\\\\test' } } },
    ]);
    assert.deepEqual(where.user, { accountStatus: 'SUSPENDED' });
});

test('uses explicit relation selection and stable ordering', async () => {
    const db = makeDb();
    await findWorkers({ cooperativeId, skip: 0, take: 20 }, db);
    const args = db.calls.find(([name]) => name === 'findMany')[1];

    assert.deepEqual(args.orderBy, [{ joiningDate: 'desc' }, { id: 'asc' }]);
    assert.deepEqual(args.select, {
        id: true,
        userId: true,
        cooperativeId: true,
        serviceId: true,
        fullName: true,
        profileStatus: true,
        isAvailable: true,
        joiningDate: true,
        user: { select: { phoneNumber: true, accountStatus: true } },
    });
});
