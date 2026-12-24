import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import cookieParser from 'cookie-parser';
import jwt from 'jsonwebtoken';
import { prisma } from '../../../database/prisma.js';
import { env } from '../../../config/env.js';
import { errorMiddleware } from '../../../middlewares/error.middleware.js';
import { notFoundMiddleware } from '../../../middlewares/not-found.middleware.js';
import apiRouter from '../../../routes/index.js';

const body = {
    cooperativeId: '550e8400-e29b-41d4-a716-446655440000',
    serviceId: '550e8400-e29b-41d4-a716-446655440001',
    fullName: 'Test Worker',
    phoneNumber: '+919876543210',
};

async function startTestServer(t) {
    const app = express();
    app.use(express.json());
    app.use(cookieParser());
    app.use('/api', apiRouter);
    app.use(notFoundMiddleware);
    app.use(errorMiddleware);

    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
    const address = server.address();
    return `http://127.0.0.1:${address.port}/api/v1/workers`;
}

async function post(url, { token, json = body } = {}) {
    const headers = { 'content-type': 'application/json' };
    if (token) headers.cookie = `accessToken=${token}`;
    const response = await fetch(url, { method: 'POST', headers, body: JSON.stringify(json) });
    return { status: response.status, body: await response.json() };
}

async function get(url, { token } = {}) {
    const headers = {};
    if (token) headers.cookie = `accessToken=${token}`;
    const response = await fetch(url, { method: 'GET', headers });
    return { status: response.status, body: await response.json() };
}

function makeAuthenticatedWorkerToken(t) {
    const sessionFindFirst = prisma.authSession.findFirst;
    prisma.authSession.findFirst = async () => ({
        user: { id: '550e8400-e29b-41d4-a716-446655440099', phoneNumber: '+919999999999', accountStatus: 'ACTIVE' },
    });
    t.after(() => { prisma.authSession.findFirst = sessionFindFirst; });
    const originalAccessSecret = env.JWT_ACCESS_SECRET;
    env.JWT_ACCESS_SECRET = 'worker-route-test-secret';
    t.after(() => { env.JWT_ACCESS_SECRET = originalAccessSecret; });
    return jwt.sign({
        sub: '550e8400-e29b-41d4-a716-446655440099',
        sid: '550e8400-e29b-41d4-a716-446655440098',
        type: 'access',
    }, env.JWT_ACCESS_SECRET, { expiresIn: '5m' });
}

function stubRegistrationTransaction(t) {
    let calls = 0;
    const key = '$' + 'transaction';
    const original = prisma[key];
    prisma[key] = async () => { calls += 1; throw new Error('registration transaction must not run'); };
    t.after(() => { prisma[key] = original; });
    return { callCount: () => calls };
}

test('mounted Worker route rejects unauthenticated requests with shared flat error envelope', async (t) => {
    const url = await startTestServer(t);
    const transaction = stubRegistrationTransaction(t);

    const response = await post(url);

    assert.equal(response.status, 401);
    assert.equal(response.body.success, false);
    assert.equal(response.body.code, 'UNAUTHORIZED');
    assert.equal(typeof response.body.message, 'string');
    assert.equal('error' in response.body, false);
    assert.equal(transaction.callCount(), 0);
});

test('rejects invalid access tokens before authorization or registration', async (t) => {
    const url = await startTestServer(t);
    const transaction = stubRegistrationTransaction(t);

    const response = await post(url, { token: 'invalid-token' });

    assert.equal(response.status, 401);
    assert.equal(response.body.code, 'INVALID_ACCESS_TOKEN');
    assert.equal(transaction.callCount(), 0);
});

test('authenticated request reaches the mounted route, fails closed, and performs no registration writes', async (t) => {
    const url = await startTestServer(t);
    const transaction = stubRegistrationTransaction(t);
    const sessionFindFirst = prisma.authSession.findFirst;
    prisma.authSession.findFirst = async () => ({
        user: { id: '550e8400-e29b-41d4-a716-446655440099', phoneNumber: '+919999999999', accountStatus: 'ACTIVE' },
    });
    t.after(() => { prisma.authSession.findFirst = sessionFindFirst; });
    const originalAccessSecret = env.JWT_ACCESS_SECRET;
    env.JWT_ACCESS_SECRET = 'worker-route-test-secret';
    t.after(() => { env.JWT_ACCESS_SECRET = originalAccessSecret; });
    const token = jwt.sign({
        sub: '550e8400-e29b-41d4-a716-446655440099',
        sid: '550e8400-e29b-41d4-a716-446655440098',
        type: 'access',
    }, env.JWT_ACCESS_SECRET, { expiresIn: '5m' });

    const response = await post(url, { token });

    assert.equal(response.status, 503);
    assert.equal(response.body.success, false);
    assert.equal(response.body.code, 'WORKER_AUTHORIZATION_UNAVAILABLE');
    assert.equal(response.body.message, 'Cooperative administrator authorization is not available.');
    assert.equal('error' in response.body, false);
    assert.equal(transaction.callCount(), 0);
});

test('GET listing route rejects unauthenticated requests before query validation or listing', async (t) => {
    const url = await startTestServer(t);
    let listingCalls = 0;
    const originalFindMany = prisma.worker.findMany;
    const originalCount = prisma.worker.count;
    prisma.worker.findMany = async () => { listingCalls += 1; return []; };
    prisma.worker.count = async () => { listingCalls += 1; return 0; };
    t.after(() => {
        prisma.worker.findMany = originalFindMany;
        prisma.worker.count = originalCount;
    });

    const response = await get(url);

    assert.equal(response.status, 401);
    assert.equal(response.body.code, 'UNAUTHORIZED');
    assert.equal(listingCalls, 0);
});

test('GET listing validates query before failing closed and never queries worker data', async (t) => {
    const url = await startTestServer(t);
    const token = makeAuthenticatedWorkerToken(t);
    let listingCalls = 0;
    const originalFindMany = prisma.worker.findMany;
    const originalCount = prisma.worker.count;
    prisma.worker.findMany = async () => { listingCalls += 1; return []; };
    prisma.worker.count = async () => { listingCalls += 1; return 0; };
    t.after(() => {
        prisma.worker.findMany = originalFindMany;
        prisma.worker.count = originalCount;
    });

    const invalid = await get(`${url}?cooperativeId=invalid`, { token });
    assert.equal(invalid.status, 400);
    assert.equal(invalid.body.code, 'VALIDATION_ERROR');
    assert.equal(listingCalls, 0);

    const valid = await get(`${url}?cooperativeId=550e8400-e29b-41d4-a716-446655440000`, { token });
    assert.equal(valid.status, 503);
    assert.equal(valid.body.success, false);
    assert.equal(valid.body.code, 'WORKER_AUTHORIZATION_UNAVAILABLE');
    assert.equal(valid.body.message, 'Cooperative administrator authorization is not available.');
    assert.equal('error' in valid.body, false);
    assert.equal(listingCalls, 0);
});
