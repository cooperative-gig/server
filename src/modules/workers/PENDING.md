# Pending tasks — Worker Module

**Batch 1 status:** Core registration implementation is frozen for further feature development. Its HTTP route remains fail-closed pending cooperative-scoped authorization and module integration.

**Batch 2 status:** Worker listing validation, repository, service, controller, and GET route are implemented. `GET /api/v1/workers` intentionally remains fail-closed pending the same cooperative-scoped authorization dependency. Do not enable either endpoint until the authorization and referenced module contracts below exist.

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
| WR-P02 | Role-based authorization | Permit only users with an active `COOPERATIVE_ADMIN` role for both registration and listing. Auth contains global role assignments, but no Worker route currently has a complete trusted role-and-resource authorization contract. | Auth authorization contract |
| WR-P03 | Cooperative-scoped authorization | For both Worker endpoints, verify that the actor has administrator access to the cooperative in the request. Auth role assignments are not cooperative scoped. No Cooperative model, membership table, or authorization interface exists; files under `src/modules/cooperatives/` are empty placeholders. | Cooperative / Auth; membership source-of-truth and trusted assignment lifecycle |
| WR-P04 | Cooperative existence | Validate that the requested cooperative exists for registration and listing authorization. The current Worker query can scope by an arbitrary UUID, but that does not establish access. | Cooperative module and integrated schema |
| WR-P05 | Cooperative status | Require an eligible active cooperative. | Cooperative module |
| WR-P06 | Service existence | Validate the selected service. | Service module |
| WR-P07 | Service status | Require an active service. | Service module |
| WR-P08 | Cooperative service eligibility | Verify that the cooperative offers the selected service. | Cooperative / Service modules |
| WR-P11 | Foreign key constraints | Worker `cooperativeId` and `serviceId` have no current relations. Cooperative and Service entities/relations must be defined before proposing safe foreign keys. | Integrated schema; migration-history reconciliation and approval required |
| WR-P12 | Audit logging | Registration audit event is not part of the current Auth or Worker contracts. | Audit module |
| WR-P14 | Integration and regression testing | Current full suite: 30 passed, 0 failed (7 validation, 3 repository/query, 14 service, 1 controller, 5 mounted HTTP tests). A separate real PostgreSQL listing run passed against shared dev using a rolled-back fixture transaction. Registration database behavior and Auth OTP/session regression coverage remain unverified; repeatable isolated integration setup is still useful for CI. | Registration/Auth regression coverage; repeatable integration environment |
| WR-P15 | Active role uniqueness | Introduce a database-level partial unique index to prevent duplicate active UserRole assignments across all database writers. | Auth / Database approval |
| WR-P16 | Concurrent Auth provisioning | Resolve the first-time OTP verification and Worker registration account creation race. | Auth module |
| WR-P17 | Migration history reconciliation | Investigate and reconcile inconsistent local and shared migration histories before applying further schema changes. | Database / Team coordination |
| WR-P18 | Concurrent account status changes | Review registration behaviour when the target User is suspended or disabled during registration. | Auth account lifecycle |
| WR-P19 | Repeatable listing database integration | One real shared-dev run verified cooperative scope, account-status and availability filters, name/phone search with literal wildcard handling, ordering, pagination, matching count, and empty results. Its fixture transaction was intentionally rolled back. Provide a repeatable isolated setup for CI. | Repeatable isolated PostgreSQL integration environment |
| WR-P20 | Listing performance review | Review query plans and data volume before adding an index for cooperative-scoped joining-date order or common filters. No index or schema change is included in Batch 02. | Representative data and normal schema/migration review |

## Batch 2 listing implementation

- `GET /api/v1/workers` is mounted with authentication, strict query validation, and a fail-closed authorization check.
- Query validation supports cooperative/service UUIDs, search, exact profile status, account status, availability, and bounded offset pagination.
- Prisma applies cooperative scope and optional filters in the database. Search targets `Worker.fullName` and the related `User.phoneNumber`; selected User fields are limited to phone number and account status.
- Listing and count use identical filters. Reads execute independently, so concurrent writes may cause small count/list differences.
- The service maps an explicit response shape and returns `joiningDate` as `YYYY-MM-DD`.
- The route currently returns `WORKER_AUTHORIZATION_UNAVAILABLE` for valid authenticated requests before any listing query. It does not yet expose worker data.
- Offset pagination can shift between requests when concurrent inserts or deletes occur.
- A real listing integration run was performed against shared dev after explicit developer authorization. It used an intentionally rolled-back transaction and verified no fixture users remained. No schema edit, migration, seed, or persistent database change was made.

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
- Cooperative/service existence and status cannot be verified until their module contracts and persistence models are available. The Cooperative and Administration module files currently contain no implementation, and no Cooperative Prisma model exists.
- No database migration, schema edit, or seed was run. Registration/Auth integration prerequisites are an isolated PostgreSQL URL/schema and a harness that can safely isolate transaction tests. Required cases: registration commit; injected Worker insert failure rollback; concurrent same-phone provisioning; concurrent same-user Worker creation; concurrent active role assignment; and inspection of Prisma 7 adapter constraint metadata. Listing query behavior has a separate passed shared-dev integration run (WR-P19).
- Auth regression tests for OTP request/verification (without SMS delivery), first-time customer creation, existing role preservation, sessions, refresh rotation, and logout have not been added or run.

## Pending design decisions

| ID | Decision | Current state |
|---|---|---|
| WR-D01 | Source and authorization of `cooperativeId` | Supplied in the request body; the actor's authority over that cooperative is not implemented. The endpoint fails closed. |
| WR-D05 | Worker activation and onboarding lifecycle | Profile is created as `APPROVED`; subsequent activation and onboarding behavior is not defined or implemented. |
| WR-D06 | Qualification verification | Qualification submission and verification are not part of registration. |
| WR-D08 | Worker transfer | Transfer between cooperatives is not implemented; duplicate registration into another cooperative remains a conflict. |
| WR-D09 | Cooperative administrator assignment lifecycle | A trusted source and process for assigning/revoking a user's cooperative-admin access must be selected before cooperative-scoped Worker authorization can be enabled. No public or internal Cooperative assignment contract currently exists. |

## Internal Auth contract

Auth service exports `findOrCreateUser({ phoneNumber, tx })` and `ensureUserRole({ userId, roleName, assignedBy, tx })`. These are internal service functions, not HTTP endpoints. See [auth.md](../../../docs/AUTH/auth.md) for the contract note.
