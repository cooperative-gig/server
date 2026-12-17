# Pending tasks — Worker Registration API

**Batch 1 status:** Core registration implementation is frozen for further feature development. The automated mocked and HTTP tests passed. HTTP registration remains fail-closed, external integration is pending, and this batch is not production-ready.

`POST /api/v1/workers` has an internal registration service, but its HTTP route intentionally remains fail-closed. Do not enable the endpoint until the authorization and referenced module contracts below exist.

## Completed implementation

| ID | Task | Implementation status | Mock-tested | Database-verified |
|---|---|---|---|---|
| WR-P01 | Authentication | `protect` is applied to the HTTP route; the route also fails closed when cooperative authorization is unavailable. | Yes: HTTP tests cover unauthenticated, invalid-token, and authenticated fail-closed requests. | No: session lookup was stubbed in HTTP tests. |
| WR-P09 | Centralized User identity | Auth resolves/provisions a central User by `phoneNumber`; Worker stores its `userId`. | Yes: service tests use a mocked transaction client for new and existing Users. | No. |
| WR-P10 | Auth phone number format | Worker validation matches Auth's `+91` Indian mobile format. | Yes: validation tests. | Not applicable. |
| WR-P13 | Transaction orchestration | Auth user resolution, role assignment, Worker lookup, and Worker creation receive the transaction client from the Worker service. | Yes: service tests model transaction propagation and rollback on failure. | No: rollback and transaction behavior were not tested against PostgreSQL. |

## Pending implementation

| ID | Task | Description | Dependency |
|---|---|---|---|
| WR-P02 | Role-based authorization | Permit only active `COOPERATIVE_ADMIN` actors; the current route returns `WORKER_AUTHORIZATION_UNAVAILABLE`. | Auth authorization contract |
| WR-P03 | Cooperative-scoped authorization | Verify the actor can register for the supplied cooperative. Auth sessions expose no cooperative scope, and no membership model/interface is present. | Cooperative / Auth |
| WR-P04 | Cooperative existence | Validate the supplied cooperative. | Cooperative module |
| WR-P05 | Cooperative status | Require an eligible active cooperative. | Cooperative module |
| WR-P06 | Service existence | Validate the selected service. | Service module |
| WR-P07 | Service status | Require an active service. | Service module |
| WR-P08 | Cooperative service eligibility | Verify that the cooperative offers the selected service. | Cooperative / Service modules |
| WR-P11 | Foreign key constraints | `cooperativeId` and `serviceId` have no current relations. Propose schema/migration work separately. | Integrated schema; approval required |
| WR-P12 | Audit logging | Registration audit event is not part of the current Auth or Worker contracts. | Audit module |
| WR-P14 | Test coverage | The local suite covers validation (4 tests), mocked registration service flows (11 tests), and mounted HTTP authentication/fail-closed behaviour (3 tests), with 18 passing tests. Real PostgreSQL integration tests and Auth regression tests remain pending. | Isolated PostgreSQL test database and Auth test coverage |
| WR-P15 | Active role uniqueness | Introduce a database-level partial unique index to prevent duplicate active UserRole assignments across all database writers. | Auth / Database approval |
| WR-P16 | Concurrent Auth provisioning | Resolve the first-time OTP verification and Worker registration account creation race. | Auth module |
| WR-P17 | Migration history reconciliation | Investigate and reconcile inconsistent local and shared migration histories before applying further schema changes. | Database / Team coordination |
| WR-P18 | Concurrent account status changes | Review registration behaviour when the target User is suspended or disabled during registration. | Auth account lifecycle |

## Implemented rules and limitations

- Auth resolves or creates one User by unique `phoneNumber`; new accounts use the schema `ACTIVE` default and remain unverified.
- Suspended/disabled target accounts fail with `ACCOUNT_UNAVAILABLE`.
- One Worker profile per User is enforced by the existing unique `Worker.userId` constraint. Duplicate profiles fail with `WORKER_ALREADY_EXISTS`, including re-registration to another cooperative.
- Existing role assignments are retained. `WORKER` is assigned only if not already active; `CUSTOMER` is not assigned by this flow. Missing seeded role fails with `ROLE_CONFIGURATION_ERROR`.
- Phone verification remains exclusively in OTP verification.
- User resolution, role assignment, and Worker creation share one transaction. Service tests verify that one mocked transaction client is passed to the operations and model rollback on failure; they do not establish actual PostgreSQL rollback. Advisory locking serializes concurrent active-role checks through this service. The schema itself still has no partial unique constraint preventing duplicate active UserRole rows from other write paths.
- Proposed schema improvement only; do not apply without the normal schema/migration approval and isolated migration review:

  ```sql
  CREATE UNIQUE INDEX uq_user_roles_active_assignment
  ON user_roles (user_id, role_id)
  WHERE revoked_at IS NULL;
  ```
- User provisioning uses `createMany({ skipDuplicates: true })` and then reads by phone. It prevents duplicate User rows and avoids updating an existing User. It has not been verified under real concurrent transactions.
- A simultaneous first-time OTP verification and Worker registration can race: OTP verification currently uses `User.create`, while Worker provisioning uses duplicate-skipping `createMany`. The phone unique constraint prevents duplicate accounts, but OTP verification may receive a unique conflict and fail for that attempt. No OTP/session behavior was changed.
- Direct approval sets `reviewedBy` to the authenticated registering actor and `reviewedAt` to registration time. The actor is also the `UserRole.assignedBy` value.
- Cooperative/service existence and status cannot be verified until their module interfaces are available.
- No database migration, schema edit, seed, or database integration test was run. Integration prerequisites are an isolated PostgreSQL URL/schema and a test harness that can safely clear only that isolated database. Required cases: registration commit; injected Worker insert failure rollback; concurrent same-phone provisioning; concurrent same-user Worker creation; concurrent active role assignment; and inspection of Prisma 7 adapter constraint metadata.
- Auth regression tests for OTP request/verification (without SMS delivery), first-time customer creation, existing role preservation, sessions, refresh rotation, and logout have not been added or run.

## Pending design decisions

| ID | Decision | Current state |
|---|---|---|
| WR-D01 | Source and authorization of `cooperativeId` | Supplied in the request body; the actor's authority over that cooperative is not implemented. The endpoint fails closed. |
| WR-D05 | Worker activation and onboarding lifecycle | Profile is created as `APPROVED`; subsequent activation and onboarding behavior is not defined or implemented. |
| WR-D06 | Qualification verification | Qualification submission and verification are not part of registration. |
| WR-D08 | Worker transfer | Transfer between cooperatives is not implemented; duplicate registration into another cooperative remains a conflict. |

## Internal Auth contract

Auth service exports `findOrCreateUser({ phoneNumber, tx })` and `ensureUserRole({ userId, roleName, assignedBy, tx })`. These are internal service functions, not HTTP endpoints. See [auth.md](../../../docs/AUTH/auth.md) for the contract note.
