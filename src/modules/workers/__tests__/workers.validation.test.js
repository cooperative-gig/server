import test from 'node:test';
import assert from 'node:assert/strict';
import { listWorkersQuerySchema, registerWorkerSchema } from '../workers.validation.js';

const validBody = {
    cooperativeId: '550e8400-e29b-41d4-a716-446655440000',
    serviceId: '550e8400-e29b-41d4-a716-446655440001',
    fullName: '  Test Worker  ',
    phoneNumber: '+919876543210',
};

test('accepts registration request and trims fullName', () => {
    const parsed = registerWorkerSchema.body.safeParse(validBody);
    assert.equal(parsed.success, true);
    assert.equal(parsed.data.fullName, 'Test Worker');
});

test('requires the Auth +91 Indian mobile number format', () => {
    for (const phoneNumber of ['9876543210', '+915876543210', '+91987654321', '+919876543210x']) {
        assert.equal(registerWorkerSchema.body.safeParse({ ...validBody, phoneNumber }).success, false);
    }
});

test('requires UUIDs and all required fields', () => {
    assert.equal(registerWorkerSchema.body.safeParse({ ...validBody, cooperativeId: 'bad-id' }).success, false);
    assert.equal(registerWorkerSchema.body.safeParse({ ...validBody, serviceId: 'bad-id' }).success, false);
    const { phoneNumber, ...missingPhone } = validBody;
    assert.equal(registerWorkerSchema.body.safeParse(missingPhone).success, false);
});

test('rejects client controlled identity, role, status, review, and availability fields', () => {
    for (const field of ['userId', 'role', 'accountStatus', 'profileStatus', 'reviewedBy', 'isAvailable']) {
        assert.equal(registerWorkerSchema.body.safeParse({ ...validBody, [field]: 'client-value' }).success, false);
    }
});

const cooperativeId = '550e8400-e29b-41d4-a716-446655440000';

test('validates list query filters, trims text, and applies pagination defaults', () => {
    const parsed = listWorkersQuerySchema.safeParse({ cooperativeId, search: '  Ramesh  ', profileStatus: ' PENDING ' });
    assert.equal(parsed.success, true);
    assert.deepEqual(parsed.data, {
        cooperativeId,
        search: 'Ramesh',
        profileStatus: 'PENDING',
        page: 1,
        limit: 20,
    });
});

test('validates UUIDs, account status, and literal availability values', () => {
    assert.equal(listWorkersQuerySchema.safeParse({ cooperativeId, serviceId: 'bad' }).success, false);
    assert.equal(listWorkersQuerySchema.safeParse({ cooperativeId, accountStatus: 'PENDING' }).success, false);
    assert.equal(listWorkersQuerySchema.safeParse({ cooperativeId, isAvailable: 'yes' }).success, false);
    assert.equal(listWorkersQuerySchema.parse({ cooperativeId, isAvailable: 'false' }).isAvailable, false);
    assert.equal(listWorkersQuerySchema.parse({ cooperativeId, isAvailable: 'true' }).isAvailable, true);
});

test('rejects malformed, repeated, unknown, and unsafe pagination query values', () => {
    for (const query of [
        {},
        { cooperativeId, unknown: 'x' },
        { cooperativeId, search: ['one', 'two'] },
        { cooperativeId, page: '1.5' },
        { cooperativeId, page: '0' },
        { cooperativeId, limit: '101' },
        { cooperativeId, page: '99999999', limit: '100' },
    ]) {
        assert.equal(listWorkersQuerySchema.safeParse(query).success, false);
    }
    assert.equal(listWorkersQuerySchema.safeParse({ cooperativeId, search: '   ' }).success, false);
    assert.equal(listWorkersQuerySchema.safeParse({ cooperativeId, search: 'x'.repeat(101) }).success, false);
});
