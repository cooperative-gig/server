# Worker Registration API

**Endpoint:** `POST /api/v1/workers`

**Batch 1 status:** Core registration implementation is frozen for further feature development. Automated mocked and HTTP tests passed. HTTP registration remains fail-closed; external integration is pending, and the batch is not production-ready.

## Request

Requires the Auth access cookie. The JSON body is strict; unknown fields are rejected.

```json
{
  "cooperativeId": "550e8400-e29b-41d4-a716-446655440000",
  "serviceId": "550e8400-e29b-41d4-a716-446655440001",
  "fullName": "Test Worker",
  "phoneNumber": "+919876543210"
}
```

`cooperativeId` and `serviceId` are UUIDs. `fullName` is trimmed and must be 2–100 characters. `phoneNumber` follows Auth's `+91` plus ten digits format, with the first national digit from 6–9. The client cannot supply user, role, status, reviewer, or availability values.

## Success response

If the route's authorization dependency is implemented, success is HTTP 201:

```json
{
  "success": true,
  "code": "WORKER_REGISTERED",
  "message": "Worker registered successfully.",
  "data": {
    "id": "worker-uuid",
    "userId": "user-uuid",
    "cooperativeId": "550e8400-e29b-41d4-a716-446655440000",
    "serviceId": "550e8400-e29b-41d4-a716-446655440001",
    "fullName": "Test Worker",
    "joiningDate": "2026-12-17T00:00:00.000Z",
    "profileStatus": "APPROVED",
    "isAvailable": false,
    "availabilityStartTime": null,
    "availabilityEndTime": null,
    "requestedAt": "2026-12-17T00:00:00.000Z",
    "reviewedBy": "administrator-user-uuid",
    "reviewedAt": "2026-12-17T00:00:00.000Z",
    "rejectionReason": null
  }
}
```

## Errors

| Status | Code | Meaning |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Missing, malformed, or unknown request fields |
| 401 | `UNAUTHORIZED`, `INVALID_ACCESS_TOKEN` | Authentication is missing or invalid |
| 403 | `ACCOUNT_UNAVAILABLE` | Target user is suspended or disabled |
| 409 | `WORKER_ALREADY_EXISTS` | Target user already has a worker profile |
| 500 | `ROLE_CONFIGURATION_ERROR` | Seeded `WORKER` role is missing |
| 503 | `WORKER_AUTHORIZATION_UNAVAILABLE` | Cooperative scoped administrator authorization is not implemented; HTTP request is refused |

Errors use the shared flat envelope, for example:

```json
{
  "success": false,
  "code": "WORKER_ALREADY_EXISTS",
  "message": "A worker with this phone number already exists."
}
```

## Workflow and boundaries

The Worker service runs account resolution, role assignment, duplicate detection, and profile creation in one Prisma transaction. It calls the internal Auth service contracts `findOrCreateUser({ phoneNumber, tx })` and `ensureUserRole({ userId, roleName, assignedBy, tx })`; it does not import the Auth repository. User provisioning uses `createMany({ skipDuplicates: true })` followed by a lookup, so concurrent Worker requests use the unique phone constraint without modifying an existing User. `Worker.userId` is unique and guards concurrent profile creation. A PostgreSQL transaction advisory lock serializes active assignment checks for the same user and role because the schema has no partial unique constraint for active roles. These concurrency guarantees have only been inspected and mocked, not exercised against PostgreSQL.

Existing accounts and their roles are preserved. Registration does not add `CUSTOMER` or modify `phoneVerifiedAt`. New users retain the schema's `ACTIVE` default, with verification unset. Direct approval uses the authenticated registering administrator as `reviewedBy` and the current time as `reviewedAt`; the same actor is used for `UserRole.assignedBy`.

The route currently applies `protect` and then rejects all requests with `WORKER_AUTHORIZATION_UNAVAILABLE`. Auth role data alone cannot establish that an administrator may register workers in the requested cooperative. Cooperative and Service module interfaces are also unavailable, so existence, active status, and cooperative service eligibility are not checked yet.

## Tests

The current suite reports **18 passed, 0 failed, 0 skipped**: 4 validation tests, 11 mocked registration-service tests, and 3 HTTP tests against the mounted router. No real PostgreSQL integration tests or Auth OTP/session regression tests were executed. Real rollback, constraints, and concurrent transaction behavior remain unverified; see [PENDING.md](./PENDING.md).
