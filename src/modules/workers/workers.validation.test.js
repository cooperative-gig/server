import test from 'node:test';
import assert from 'node:assert/strict';
import { registerWorkerSchema } from './workers.validation.js';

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
