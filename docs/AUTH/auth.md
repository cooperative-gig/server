# Authentication and Authorization

This document describes the Auth database schema that currently exists in the
backend. The implementation plan and phase checklist are in
[`aalok.md`](./aalok.md). The schema source is
[`auth.prisma`](../../prisma/models/auth.prisma), loaded together with the other
Prisma model files through [`prisma7.config.js`](../../prisma7.config.js).

## Current scope

The Auth module uses phone number and OTP authentication, JWT access tokens,
refresh-token sessions, and role-based authorization. Password login is not part
of the current MVP. OTP request, verification, and the Phase 7 session and
token lifecycle are implemented.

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

There is one `User` per phone number. Users enter an Indian mobile with `+91`
and all 10 digits; the request route validates it once and uses it as provided.
That same user can have several `UserRole` assignments, so a person
who is both a customer and worker must not be represented as two separate
users. `phoneVerifiedAt` should only be set by a successful OTP verification;
the seed does not verify a phone.

Portals use the roles assigned to this one user. A `CUSTOMER` role opens
customer features; a `WORKER` role opens worker features. A person with both
roles may switch portal context while staying in the same account. The frontend
can hide unavailable portals, but the backend must check active roles on every
protected request; selecting a role in the client never grants it.

Roles describe broad access groups. Phase 9 will add a small server-side
role-to-permission map for actions such as creating a booking or updating an
assigned job, plus ownership/cooperative checks for individual records. The
current MVP does not need permission tables in the database.

### OTP challenges

`AuthOtpChallenge` stores the phone number, OTP hash, status, attempt count,
expiry, and optional user relation. It also has optional verification and
consumption timestamps. The schema intentionally has no OTP purpose or request
IP fields; the current OTP request flow supports one purpose. The status enum is:

- `OtpStatus`: `PENDING`, `VERIFIED`, `EXPIRED`.

The request flow generates six-digit OTPs, stores a keyed HMAC, applies expiry
and a per-phone resend cooldown, and sends a short `OTP: <code>` message.
OTP values must not be stored or logged in plaintext.

### Sessions

`AuthSession` belongs to a user and stores a unique refresh-token hash, expiry,
last-use time, revocation time, and creation time. The raw refresh token must be
returned only to the client and must not be stored in the database. JWT access
token creation and refresh-token rotation are not implemented by this model.

### Security log

`AccountSecurityLog` optionally links an event to a user and can record an event
type, short description, IP address, user agent, and timestamp. The OTP request
logs its event and IP address; it does not collect a user agent because the
current flow does not use that detail. The available
`SecurityEventType` values are `LOGIN_SUCCESS`, `LOGIN_FAILED`, `OTP_SENT`,
`OTP_VERIFICATION_FAILED`, `SESSION_REVOKED`, and `ACCOUNT_STATUS_CHANGED`.

## Relationships and database safeguards

- User phone numbers and role names are unique.
- Refresh-token hashes are unique. The application keeps one active session per
  user and revokes earlier sessions when a new login replaces them.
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

The OTP endpoints are `POST /api/v1/auth/otp/request` and
`POST /api/v1/auth/otp/verify`. Both require the full Indian number, for example
`+916201381611`. Phase 7 provides session-bound access tokens, refresh-token
rotation, one active session per user, and logout. Role authorization and
end-to-end test coverage remain later work; see [`aalok.md`](./aalok.md).

## Security rules for implementation

1. Store only OTP and refresh-token hashes.
2. Enforce OTP expiry, attempt limits, resend cooldown, and one-time use in
   application logic.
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

The shared database contains the Auth schema and seed data. Focused migrations
removed the unused OTP purpose/request-IP columns and then removed the unused
`BLOCKED` OTP status. No database reset was needed for those changes. The local
and shared migration histories still differ: the database has two Worker
migrations absent locally, and the local `20261201000000_auth_schema` migration
is not recorded in the shared history. A full Prisma diff currently proposes
Worker changes, so do not use a broad `db push`; apply Auth-only changes with a
focused migration.

The seed was rerun after the reset. The database now has all five system roles
and one active Platform Admin assignment. Existing rows were removed by the
reset; the seed recreated the roles and initial admin. Phase 1 is complete. See
the checklist in [`aalok.md`](./aalok.md) for the phase tracker.

## Phase 2 configuration status

The Auth environment variables are listed in `.env.example`; secret values are
left blank there so each developer can use their own credentials. The real
`.env` file must stay local and must not be committed.

| Variable | Purpose | Parsed form |
|---|---|---|
| `JWT_ACCESS_SECRET` | Signs access tokens; at least 32 characters | Secret string |
| `JWT_ACCESS_EXPIRES_IN` | Access-token lifetime, such as `15m` | Duration string |
| `JWT_REFRESH_SECRET` | Signs refresh tokens; separate from the access secret | Secret string |
| `JWT_REFRESH_EXPIRES_IN` | Refresh-token lifetime, such as `30d` | Duration string |
| `OTP_EXPIRES_IN` | OTP lifetime, configured as seconds such as `300s` | Seconds duration string |
| `OTP_MAX_ATTEMPTS` | Maximum OTP verification attempts | Positive integer |
| `OTP_RESEND_COOLDOWN` | Delay before another OTP can be requested, such as `60s` | Seconds duration string |
| `SMS_PROVIDER` | Select `textbee` or `httpsms` | Provider name; code defaults to `httpsms` if unset |
| `HTTPSMS_API_URL` | HTTPS endpoint for the SMS provider | HTTPS URL |
| `HTTPSMS_API_KEY` | SMS provider credential | Secret string |
| `HTTPSMS_FROM_PHONE` | SMS sender phone number | E.164 phone number |
| `TEXTBEE_API_URL` | TextBee send endpoint | HTTPS URL |
| `TEXTBEE_API_KEY` | TextBee API credential | Secret string |
| `TEXTBEE_DEVICE_ID` | Optional TextBee sending phone ID; omitted to use its default device | Device ID |
| `TEXTBEE_SIM_SLOT_INDEX` | Optional Android SIM slot: `0` for SIM 1, `1` for SIM 2 | Whole number |

`src/config/env.js` loads values from `.env` and exposes the OTP, JWT, and SMS
settings to the application. Values in `.env.example` are placeholders; each
developer supplies private credentials in their local `.env`.
`INITIAL_ADMIN_PHONE` is optional for the server but required by the seed.
Prisma's runtime database connection was verified with a `SELECT 1` query.
Phase 2 is complete; see
[`aalok.md`](./aalok.md) for the checklist.

## Phase 3 seed behavior

Keep the seed script. Run it explicitly with `pnpm run db:seed` after applying
migrations; it is not run automatically when the API starts. It creates or
updates the five fixed role records and assigns `PLATFORM_ADMIN` to the phone in
`INITIAL_ADMIN_PHONE`. It does not assign all five roles to that account or
automatically promote the rest of the team.

The seed is safe to rerun sequentially with the same phone: role names and user
phone numbers are unique, and it creates the active Platform Admin assignment
only when it is missing. Setting `INITIAL_ADMIN_PHONE` to a different approved
phone and running the seed creates a separate user with a Platform Admin role.
The new user is unverified and must complete OTP verification before login.

All team members share the configured database. Run the seed one at a time, and
only set `INITIAL_ADMIN_PHONE` to a phone approved for Platform Admin access.
Keep `.env` private; `.env.example` leaves phone and secret values blank. A
single user can later receive additional roles through trusted server-side
assignment; do not create another user record just to add a role.

The seed accepts either a 10-digit Indian mobile number or an already normalized
`+91` number in `INITIAL_ADMIN_PHONE`. It stores the phone in `+91` form. The
seed was run repeatedly against the shared development database.
Verification found all five roles, one active Platform Admin assignment for the
configured phone, and no duplicate active user-role assignments. Its phone
verification flag is unset so OTP verification is required. Phase 3 is
complete; see [`aalok.md`](./aalok.md) for the phase tracker.

## Phase 4 SMS provider

`src/modules/notifications/sms/sms.service.js` supports two providers selected
with `SMS_PROVIDER`. Set up one provider in your local `.env`; never commit or
share its API key.

### TextBee (default in `.env.example`)

1. Create an account, verify the email, install the Android app, connect the
   phone, and allow SMS access using the [TextBee setup guide](https://textbee.dev/docs/getting-started).
2. Create an API key in the [TextBee dashboard](https://app.textbee.dev/dashboard)
   and register the phone as described in
   [device registration](https://textbee.dev/docs/getting-started/registering-a-device).
3. Set `SMS_PROVIDER=textbee` and `TEXTBEE_API_KEY`. `TEXTBEE_DEVICE_ID` is
   optional; omit it to use the default device. Set `TEXTBEE_SIM_SLOT_INDEX=0`
   for SIM 1 or `1` for SIM 2. See the [SIM selection guide](https://textbee.dev/docs/sending-sms/choosing-a-sim).

### httpSMS (alternative)

1. Install and connect the [httpSMS Android app](https://github.com/NdoleStudio/httpsms/releases/latest/download/HttpSms.apk)
   to the phone that will send messages.
2. Get an account API key from [httpSMS settings](https://httpsms.com/settings).
3. Set `SMS_PROVIDER=httpsms`, `HTTPSMS_API_KEY`, and `HTTPSMS_FROM_PHONE` to
   the connected sender's full number, including `+91`. Keep the default
   `HTTPSMS_API_URL` unless the provider changes its endpoint. See the [httpSMS API guide](https://docs.httpsms.com/).

For either provider, put the values in your local `server/.env`. Restart the
server, then try `POST /api/v1/auth/otp/request` in Apidog with a full `+91`
phone number. The API reports provider acceptance; check the provider
dashboard and handset for delivery. The request route validates the number
once and passes it unchanged to the selected provider.

The SMS service checks that message content is present. Provider acceptance
confirms only that the message was queued, not delivered. TextBee message state
can be checked in its dashboard. The project team confirmed both provider
flows work.
Provider rejection, network failure, and timeout use the shared API error
envelope with safe codes and messages. Provider response bodies and credentials
are not returned. See
[`aalok.md`](./aalok.md) for the Phase 4 checklist.

## Phase 5 OTP request

The request route validates a full Indian mobile number in `+91` form once,
generates a six-digit random code, stores only its HMAC, applies expiry
from `OTP_EXPIRES_IN`, and enforces `OTP_RESEND_COOLDOWN` per phone. It sends
`OTP: <code>` and never returns the OTP in its HTTP response. SMS request
failures expire the unsent challenge and return a safe error.
`OTP_HASH_SECRET` must be private and configured in `.env`.

A successful request returns HTTP `202` with a message only:

```json
{
  "success": true,
  "code": "OTP_SENT",
  "message": "If this number can receive messages, a verification code has been sent."
}
```

Expiry and resend timing are enforced by the server and are not included in the
success response.

The Auth model is aligned with the shared database. The project team confirmed
both SMS providers work. The OTP request logs the request IP; User-Agent
collection was removed because this flow does not need it. Optional future
hardening includes IP-based OTP rate limiting and asynchronous provider delivery
updates. See [`aalok.md`](./aalok.md) for the tracker.

## Phase 6 OTP verification

`POST /api/v1/auth/otp/verify` accepts the full `+91` phone number and a
six-digit OTP. It checks the latest unexpired challenge, enforces the attempt
limit, compares the HMAC safely, and marks a valid challenge verified and
consumed so it cannot be reused. A first-time verified phone creates one
central `User` and receives only the `CUSTOMER` role. Existing users keep their
current role assignments. Suspended or disabled accounts are rejected. The
response returns the user and active role names. Phase 7 also sets access and
refresh tokens as HTTP-only cookies.

Each incorrect code adds one to `attemptCount`. At `OTP_MAX_ATTEMPTS` (default
`5`), the challenge expires; the user must request a new OTP. The successful
Apidog verification has been confirmed. Automated end-to-end coverage is tracked
in Phase 12.

Example success response:

```json
{
  "success": true,
  "code": "OTP_VERIFIED",
  "message": "Phone number verified successfully.",
  "data": {
    "user": {
      "id": "user-id",
      "phoneNumber": "+916201381611",
      "accountStatus": "ACTIVE"
    },
    "roles": ["CUSTOMER"]
  }
}
```

## Phase 7 JWT and sessions

Successful OTP verification creates an access token and refresh token. Both
contain the user ID and session ID. The database stores only a SHA-256 hash of
the refresh token. Protected requests check that the session is still active,
so logout and a new login immediately invalidate the previous access token.

There is one active session per user. Signing in by OTP on another device
revokes the previous session, so that device must sign in again. Refresh
replaces the stored token hash once; reuse of an old refresh token fails.
`POST /api/v1/auth/logout` revokes the session and clears both cookies. A
separate logout-all route is unnecessary because each user has one session.
After this session-ID change, older tokens must be replaced with one OTP sign-in.

Session database operations live in `auth.session.repository.js`. Audit writes
live in `auth.security.repository.js`. These logs help review OTP and session
events; they do not decide access. OTP values and raw tokens are never logged.

## Phase 8 Authentication middleware

Private routes use `protect` from `src/middlewares/auth.middleware.js`. It reads
the HTTP-only `accessToken` cookie, checks the JWT and its session ID, loads the
active user/session, and attaches the user to `req.user`. Missing or invalid
authentication returns HTTP `401`. OTP request/verification and refresh/logout
remain public routes because each checks its own request data or cookie.
Authorization by role and permissions is Phase 9.

## Internal registration service contracts

The Auth service exports two internal functions for trusted module orchestration:

- `findOrCreateUser({ phoneNumber, tx })` uses duplicate-skipping `createMany` and a follow-up lookup to resolve the unique phone number or provision a User using schema defaults without changing an existing row. It does not verify the phone. The caller must supply the transaction client.
- `ensureUserRole({ userId, roleName, assignedBy, tx })` requires an existing seeded Role and ensures an active assignment, retaining revoked historical rows. It returns `null` when the named Role is missing. The caller must supply the transaction client so role changes are atomic with the calling module's writes.

These are service-to-service contracts, not public routes. Active role checks use a PostgreSQL transaction advisory lock because `UserRole` has no database constraint for one active user/role pair. This coordinates callers using this Auth function; it does not constrain unrelated database writers.
