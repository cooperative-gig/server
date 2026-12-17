# Worker Module — API Documentation

**Location:** `src/modules/workers/API.md`  
**Base path:** `/api/v1`  
**Status:** Partially implemented — core registration tested; security and integration pending.

## Endpoint index

| Method | Path | Description | Status |
|---|---|---|---|
| POST | `/api/v1/workers` | Register a worker | Partially implemented |

## 1. Register Worker

### Endpoint

`POST /api/v1/workers`

Registers a worker directly under a cooperative. The intended caller is an authorized administrator of that cooperative. No separate membership application or approval workflow is currently implemented.

### Authentication and authorization

Currently not enforced. The endpoint accepts `cooperativeId` from the request body. Authentication, role checks and cooperative-scoped authorization must be implemented before production use.

### Request body

Content-Type: `application/json`

| Field | Type | Required | Validation |
|---|---|---|---|
| `cooperativeId` | string | Yes | UUID |
| `serviceId` | string | Yes | UUID |
| `fullName` | string | Yes | Trimmed; 2–100 characters |
| `phone` | string | Yes | Trimmed; 10 digits, starting with 6–9 |

Unknown fields are rejected. Phone numbers with a `+91` prefix are not currently accepted. UUID validation checks format, not entity existence.

### Request example

```json
{
  "cooperativeId": "550e8400-e29b-41d4-a716-446655440000",
  "serviceId": "550e8400-e29b-41d4-a716-446655440001",
  "fullName": "Test Worker",
  "phone": "9876543210"
}
```

### Success response — 201 Created

The controller returns `success: true`, the message `Worker registered successfully`, and the created worker in `data`.

Illustrative response (generated identifiers and dates vary; nullable fields and date serialization should be checked against the running API):

```json
{
  "success": true,
  "message": "Worker registered successfully",
  "data": {
    "id": "550e8400-e29b-41d4-a716-446655440002",
    "cooperativeId": "550e8400-e29b-41d4-a716-446655440000",
    "serviceId": "550e8400-e29b-41d4-a716-446655440001",
    "fullName": "Test Worker",
    "phone": "9876543210",
    "joiningDate": "2026-11-29T00:00:00.000Z",
    "profileStatus": "APPROVED",
    "accountStatus": "INACTIVE",
    "isAvailable": false,
    "availabilityStartTime": null,
    "availabilityEndTime": null,
    "requestedAt": "2026-11-29T02:00:00.000Z",
    "reviewedBy": null,
    "reviewedAt": null,
    "rejectionReason": null
  }
}
```

### Error responses

| HTTP status | Error code | Condition |
|---|---|---|
| 400 Bad Request | `VALIDATION_ERROR` | Missing, malformed or unknown request fields |
| 409 Conflict | `WORKER_ALREADY_EXISTS` | Phone already registered globally |

Validation errors are passed to the shared error middleware with message `Request validation failed.` and details containing field paths and messages. Duplicate errors use message `A worker with this phone number already exists.` The exact serialized error envelope has not been verified here; refer to the shared error middleware.

### Business rules

- A worker can belong to only one cooperative at a time.
- Phone numbers are globally unique among worker records, regardless of cooperative or account status.
- Workers with the same name but different phone numbers are allowed.
- Duplicate registration is rejected, including attempts to re-register inactive workers.
- The service checks for an existing worker before creation; the database unique constraint also protects against concurrent duplicate requests.
- The service handles Prisma `P2002` as a duplicate worker error. This assumes phone is the relevant unique constraint.

### Initial values

| Field | Value |
|---|---|
| `joiningDate` | Current date (service supplies current timestamp) |
| `requestedAt` | Current timestamp |
| `profileStatus` | `APPROVED` |
| `accountStatus` | `INACTIVE` |
| `isAvailable` | `false` |
