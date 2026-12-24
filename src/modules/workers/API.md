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

At the time Batch 1 was completed, its Worker suite reported **18 passed, 0 failed, 0 skipped**. Batch 2's current complete project suite reports **30 passed, 0 failed**; see the listing section below and [PENDING.md](./PENDING.md). Registration transaction behavior and Auth OTP/session flows still lack real PostgreSQL regression coverage.

---

# Worker Listing API

**Endpoint:** `GET /api/v1/workers`

**Implementation status:** Query validation, repository, service, response mapping, controller, and route are implemented. The HTTP route is intentionally inaccessible until cooperative-scoped authorization is available. Valid authenticated requests currently receive `WORKER_AUTHORIZATION_UNAVAILABLE`; no Worker listing query runs.

## Authentication and authorization

The route requires the Auth access cookie. The intended actor is an active `COOPERATIVE_ADMIN` with access to the requested cooperative. Auth stores broad user roles, but this repository has no cooperative model or cooperative-admin membership source of truth yet. The route therefore fails closed after authentication and validation. The `cooperativeId` query parameter is a filter and does not grant access.

## Query parameters

| Parameter | Required | Validation / default | Meaning |
|---|---|---|---|
| `cooperativeId` | Yes | UUID | Cooperative scope |
| `serviceId` | No | UUID | Exact Worker service filter |
| `search` | No | Trimmed, 1–100 characters | Literal partial match against worker name or User phone number |
| `profileStatus` | No | Trimmed, 1–50 characters | Exact Worker profile status |
| `accountStatus` | No | `ACTIVE`, `SUSPENDED`, or `DISABLED` | Exact related User status |
| `isAvailable` | No | Literal `true` or `false` | Availability filter; false is retained |
| `page` | No | Positive integer; default `1` | One-based page |
| `limit` | No | Integer 1–100; default `20` | Page size |

Unknown parameters, repeated parameters, malformed values, and offsets outside the supported integer range are rejected with `400 VALIDATION_ERROR`.

## Examples

```http
GET /api/v1/workers?cooperativeId=550e8400-e29b-41d4-a716-446655440000&page=1&limit=20
Cookie: accessToken=<access-token>
```

```http
GET /api/v1/workers?cooperativeId=550e8400-e29b-41d4-a716-446655440000&accountStatus=ACTIVE&isAvailable=false&search=Ramesh&page=2&limit=10
Cookie: accessToken=<access-token>
```

## Listing response contract

If cooperative authorization is implemented and permits the request, the controller returns HTTP 200 in this shape:

```json
{
  "success": true,
  "code": "WORKERS_FETCHED",
  "message": "Workers fetched successfully.",
  "data": [
    {
      "id": "worker-id",
      "userId": "user-id",
      "cooperativeId": "550e8400-e29b-41d4-a716-446655440000",
      "serviceId": "550e8400-e29b-41d4-a716-446655440001",
      "fullName": "Test Worker",
      "phoneNumber": "+919876543210",
      "profileStatus": "APPROVED",
      "accountStatus": "ACTIVE",
      "isAvailable": false,
      "joiningDate": "2026-12-17"
    }
  ],
  "meta": { "page": 1, "limit": 20, "total": 1, "totalPages": 1 }
}
```

Only the listed Worker fields and related User `phoneNumber` and `accountStatus` are selected and returned. Joining dates use `YYYY-MM-DD`. When no records match, the response is HTTP 200 with `data: []` and `totalPages: 0`. Pages beyond the last page also return an empty array with the requested page and accurate count metadata.

## Search, filters, ordering, and pagination

- Every list and count query includes the required `cooperativeId` predicate.
- Optional filters are combined with the cooperative scope. Name and phone search are ORed beneath that scope.
- Name matching is case-insensitive. Phone matching uses the related centralized User record and supports partial numbers.
- `%`, `_`, and `\` are escaped so search is treated as a literal substring.
- Workers are ordered by `joiningDate DESC`, then `id ASC` for deterministic ties.
- Offset pagination uses `(page - 1) * limit`. Concurrent inserts or deletions can shift records between separate page requests.
- Listing and count run as independent reads with identical filters. Concurrent writes may make their results reflect slightly different moments.

## Errors and current access behaviour

| Status | Code | Meaning |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Query is missing, malformed, repeated, or contains unknown parameters |
| 401 | `UNAUTHORIZED`, `INVALID_ACCESS_TOKEN` | Authentication is missing or invalid |
| 503 | `WORKER_AUTHORIZATION_UNAVAILABLE` | Cooperative-scoped authorization is not implemented; no listing query runs |

## Verification and limitations

- `pnpm.cmd test`: **30 passed, 0 failed**. This includes validation, mocked repository/query, service, controller response, and mounted HTTP security/regression tests.
- `git diff --check` and JavaScript syntax checks passed.
- `node src/modules/workers/__tests__/workers.database.integration.mjs`: passed against the shared dev PostgreSQL database with explicit developer authorization. It verified cooperative scope, supported filters, case-insensitive name and partial phone search, literal wildcard escaping, ordering, pagination, matching counts, and empty results. Fixtures ran inside an intentionally rolled-back transaction, followed by a check that no fixture users remained.
- The integration runner is separate from `pnpm.cmd test`; its 30 tests use mocked repository/query behavior. The database run does not establish query plans or registration transaction behavior.
- The endpoint does not serve listing data until trusted cooperative-admin membership and scope checks are implemented.
- A cooperative-scoped composite index may be useful after data-volume review; no schema or migration change was made.
