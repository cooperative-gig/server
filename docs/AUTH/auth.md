# Authentication and Authorization

This document describes the Auth database schema that currently exists in the
backend. The implementation plan and phase checklist are in
[`aalok.md`](./aalok.md). The schema source is
[`auth.prisma`](../../prisma/models/auth.prisma), loaded together with the other
Prisma model files through [`prisma7.config.js`](../../prisma7.config.js).

## Current scope

The project plan defines phone number and OTP authentication, JWT access tokens,
refresh-token sessions, and role-based authorization. Password login is not part
of the current MVP. The schema is the foundation for that flow; it does not mean
that the login APIs or security behavior are implemented yet. The files under
`src/modules/auth/` are currently empty, and there is no Auth migration in
`prisma/migrations/` yet.

## Data model

```text
User
  ├── UserRole ── Role
  ├── AuthOtpChallenge
  ├── AuthSession
  └── AccountSecurityLog
```

### User

`User` represents one account, identified by a unique phone number. It stores
phone verification time, account status, and creation/update timestamps. The
current model does not include username, password fields, or cooperative access
records.

`AccountStatus` values are:

- `ACTIVE`: account is usable, subject to authentication and authorization checks.
- `SUSPENDED`: account is temporarily blocked.
- `DISABLED`: account is administratively disabled.

### Roles and assignments

`Role` stores a unique role name and optional description. `UserRole` assigns a
role to a user and records who assigned it, when it was granted, and when it was
revoked. A user can have multiple role assignments. An assignment is currently
active when `revokedAt` is `null`.

The plan seeds these five role names: `CUSTOMER`, `WORKER`, `COOPERATIVE_ADMIN`,
`DISTRICT_ADMIN`, and `PLATFORM_ADMIN`. The database schema does not restrict
role names to this set; trusted application logic must control privileged role
assignment.

### OTP challenges

`AuthOtpChallenge` stores the phone number, OTP hash, purpose, status, attempt
count, expiry, and optional request IP and user relation. It also has optional
verification and consumption timestamps. The current enums are:

- `OtpPurpose`: `LOGIN`, `PHONE_VERIFICATION`.
- `OtpStatus`: `PENDING`, `VERIFIED`, `EXPIRED`, `BLOCKED`.

The schema does not generate, send, hash, expire, or consume OTPs by itself; those
behaviors belong to later implementation phases. OTP values must not be stored
or logged in plaintext.

### Sessions

`AuthSession` belongs to a user and stores a unique refresh-token hash, expiry,
last-use time, revocation time, and creation time. The raw refresh token must be
returned only to the client and must not be stored in the database. JWT access
token creation and refresh-token rotation are not implemented by this model.

### Security log

`AccountSecurityLog` optionally links an event to a user and can record an event
type, short description, IP address, user agent, and timestamp. The available
`SecurityEventType` values are `LOGIN_SUCCESS`, `LOGIN_FAILED`, `OTP_SENT`,
`OTP_VERIFICATION_FAILED`, `SESSION_REVOKED`, and `ACCOUNT_STATUS_CHANGED`.

## Relationships and database safeguards

- User phone numbers and role names are unique.
- Refresh-token hashes are unique.
- User role, OTP, session, and security-log relations are indexed for common
  lookups.
- Deleting a user cascades to their role assignments and sessions. Optional user
  references from OTP challenges, role assigner fields, and security logs are
  set to null when the referenced user is deleted.
- Deleting a role that has assignments is restricted.
- Models map to snake_case table names, and fields map to snake_case columns
  where specified in `auth.prisma`.

## Planned authentication flow

The target MVP flow is:

```text
phone number -> request OTP -> verify OTP -> find/create eligible user
             -> load active roles -> create session
             -> return access token and refresh token
```

Only the schema foundation exists today. The OTP request and verification APIs,
SMS delivery, token services, session lifecycle, authentication middleware,
authorization checks, and end-to-end tests remain future work according to
[`aalok.md`](./aalok.md).

## Security rules for implementation

1. Store only OTP and refresh-token hashes.
2. Enforce OTP purpose, expiry, attempt limits, resend cooldown, and one-time use
   in application logic.
3. Check account status before completing authentication and when protecting
   authenticated requests.
4. Read active role assignments from the database for authorization decisions;
   never trust a public request to grant privileged roles.
5. Revoke sessions when users log out or when account policy requires it.
6. Record important authentication and account security events without logging
   OTPs, tokens, or other secrets.

## Phase 1 status

The Auth enums and models, their relations, mapped database names, and indexes
are present in `prisma/models/auth.prisma`. The main Prisma config points to the
`prisma/` schema directory. Prisma validation passed and Prisma Client was
generated successfully.

Migration work is blocked by a mismatch between the database and local
migration history. Prisma found the Auth tables and enums in the database, but
they are not represented by a local Auth migration. It also reported an applied
`20261128212620_enforce_worker_phone_uniqueness` migration that is missing from
the local migrations directory. `prisma migrate dev` proposed resetting the
`public` schema to resolve the drift; that reset was not performed because it
would delete database data. Do not reset the database as a routine fix. First
reconcile the migration history and confirm a safe baseline strategy.

Phase 1 remains in progress until the migration history is reconciled and the
Auth migration is recorded. A read-only Prisma schema diff confirmed that the
current PostgreSQL schema matches the current Prisma models. The remaining
issue is migration history: the exact missing worker migration needs to be
recovered so a new Auth migration can be added and recorded without resetting
the database. See the checklist in [`aalok.md`](./aalok.md) for the
authoritative phase tasks.
