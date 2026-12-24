import test from 'node:test';
import assert from 'node:assert/strict';
import { prisma } from '../../../database/prisma.js';
import { listWorkers } from '../workers.controller.js';

test('lists workers from validated query and sends the shared success contract', async (t) => {
    const originalFindMany = prisma.worker.findMany;
    const originalCount = prisma.worker.count;
    const calls = [];
    prisma.worker.findMany = async (args) => {
        calls.push(['findMany', args]);
        return [{
            id: 'worker-1',
            userId: 'user-1',
            cooperativeId: 'cooperative-1',
            serviceId: 'service-1',
            fullName: 'Test Worker',
            profileStatus: 'APPROVED',
            isAvailable: false,
            joiningDate: new Date('2026-12-17T00:00:00.000Z'),
            user: { phoneNumber: '+919876543210', accountStatus: 'ACTIVE' },
        }];
    };
    prisma.worker.count = async (args) => {
        calls.push(['count', args]);
        return 1;
    };
    t.after(() => {
        prisma.worker.findMany = originalFindMany;
        prisma.worker.count = originalCount;
    });

    const response = {
        statusCode: null,
        body: null,
        status(code) { this.statusCode = code; return this; },
        json(body) { this.body = body; return this; },
    };
    const query = {
        cooperativeId: 'cooperative-1',
        isAvailable: false,
        page: 1,
        limit: 20,
    };

    await listWorkers({ validated: { query } }, response);

    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.body, {
        success: true,
        code: 'WORKERS_FETCHED',
        message: 'Workers fetched successfully.',
        data: [{
            id: 'worker-1',
            userId: 'user-1',
            cooperativeId: 'cooperative-1',
            serviceId: 'service-1',
            fullName: 'Test Worker',
            phoneNumber: '+919876543210',
            profileStatus: 'APPROVED',
            accountStatus: 'ACTIVE',
            isAvailable: false,
            joiningDate: '2026-12-17',
        }],
        meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
    });
    assert.equal(calls.length, 2);
    assert.equal(calls[0][1].where.cooperativeId, query.cooperativeId);
    assert.equal(calls[0][1].where.isAvailable, false);
});
