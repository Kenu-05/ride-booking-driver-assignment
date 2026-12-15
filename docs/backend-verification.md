# RideDispatch backend verification report

## Scope and result

Final verification was performed on branch `test/backend-integration` using the isolated local PostgreSQL database `ride_dispatch_test`. The demonstration database was not targeted. The backend is ready as an integration reference for frontend work; frontend/UI authorization remains pending.

Completed backend modules: Express app and health checks; JWT/bcrypt authentication; role and driver ownership authorization; Zod request validation; trip creation/list/retrieval and Asia/Colombo date filtering; driver eligibility preview; atomic assignment/reassignment; lifecycle transitions; cancellation release; activity timeline; PostgreSQL schema and exclusion constraints; idempotent seed and guarded reset scripts; integration documentation. The dispatcher frontend module now provides a documented integration surface, but real-browser verification remains pending.

## Test execution

| Command | Result |
|---|---|
| `cd backend; npm.cmd test` | **64 passed, 0 failed, 0 skipped**, 29.875 s (final run after reset fix) |
| `npm.cmd run test:db` | **13 passed, 0 failed, 0 skipped**, 3.284 s |
| `npm.cmd run test:auth` | **11 passed, 0 failed, 0 skipped**, 1.656 s |
| `npm.cmd run test:trips` | **13 passed, 0 failed, 0 skipped**, 7.610 s |
| `npm.cmd run test:drivers` | **11 passed, 0 failed, 0 skipped**, 5.953 s |
| `npm.cmd run test:assignment` | **12 passed, 0 failed, 0 skipped**, 7.819 s |
| `npm.cmd run test:workflow` | **11 passed, 0 failed, 0 skipped**, 8.323 s |
| `npm.cmd run db:seed` with `DATABASE_URL=$TEST_DATABASE_URL` | Succeeded; seeded `2026-12-16` using `Asia/Colombo` |
| guarded `npm.cmd run db:reset` with `DATABASE_URL=$TEST_DATABASE_URL` and exact confirmation | Succeeded; reset and reseeded `ride_dispatch_test` |

`npm test` intentionally excludes the database suite; `test:db` was run separately. The test helper requires local `ride_dispatch_test`, serializes destructive setup with an advisory lock, commits fixtures before each case, and cleans application tables afterward.

## Acceptance criteria

All eleven mandatory workflow criteria pass. The evidence is consolidated in [requirement-test-mapping.md](./requirement-test-mapping.md). In particular, `ASSIGN-11` uses two independent concurrent requests and separate database clients; `WORKFLOW-10`/`11` verify no partial concurrent lifecycle state. Mutation tests compare HTTP responses with persisted trip, history, activity, and eligibility state.

## Security and business-rule review

- JWTs are verified as HS256, require configured secret/expiry, enforce `sub`/`userId` consistency, and reload the current user. Expiry, modified payload, invalid signature, and nonexistent-user tests pass.
- bcrypt is used for password comparison; login responses contain only the safe user projection and token. Generic invalid-credential responses prevent username enumeration.
- Dispatcher-only routes and driver-owned trip access are enforced server-side. Drivers receive non-disclosing `404` for unassigned/other-driver trips.
- Repositories use parameterized SQL. Zod validates IDs, positive integers, statuses, date syntax, offset-aware timestamps, and chronological intervals.
- Trip creation, assignment/reassignment, and transitions use transactions. Trip/resource locks, version checks, deterministic resource lock order, and PostgreSQL exclusion constraints protect concurrent mutations.
- Terminal states cannot be reassigned or transitioned. Assigned cancellation preserves historical driver/vehicle IDs, releases the reservation through status-based active-trip constraints, and preserves release history and activity.
- Errors expose safe operational messages; unexpected errors return generic `500`.
- Simulated coordinates are explicit server-owned placeholders. UTC instants are used for storage/JSON; service-date filtering uses Asia/Colombo local-day bounds; query offsets require URL encoding; scheduling is half-open.

## Defect fixed

The reset script rejected valid local IPv6 PostgreSQL connections represented by `::1/128` because it did not strip the CIDR suffix before host validation. [reset.js](../backend/src/scripts/reset.js) now normalizes the address consistently with the test helper. The guarded reset was rerun successfully against `ride_dispatch_test`. No other defects required source changes, and no unnecessary dependencies or refactors were introduced.

## Seed, migration, and documentation verification

The migration defines `btree_gist`, identity tables, fixed driver/vehicle pairs, trip state/version checks, audit tables, and driver/vehicle half-open exclusion constraints. Seed data is reproducible and idempotent: two dispatchers, three drivers, capacities 2/4/6, driver3 unavailable, and three requested trips at 10:00–11:00, 10:30–11:30, and 11:00–12:00 in Asia/Colombo. DB-11 confirms repeat seed stability. The reset script is restricted to approved local RideDispatch database names and requires an interactive exact confirmation.

The ER diagram, permission matrix, and state-transition diagram match the implementation. The overlap rules are represented in the ERD/database design and database tests: active trips use `[start,end)`, completed/cancelled trips do not reserve resources, and both driver and vehicle constraints apply. Existing test documents contain historical feature-boundary notes; the consolidated report and API reference are authoritative for the completed workflow.

`.env.example` documents `PORT`, `CLIENT_URL`, `DATABASE_URL`, `TEST_DATABASE_URL`, `DEMO_SEED_DATE`, `JWT_SECRET`, and `JWT_EXPIRES_IN` without real credentials.

## Known limitations and remaining work

- Frontend dispatcher implementation and automated contract checks are present in `frontend/src/__tests__/dispatcher.test.jsx`; real-browser flows, responsive checks, and UI-level ownership checks against a running backend remain pending.
- There is no standalone assignment-history endpoint; history is persisted and reflected through activity/trip workflows.
- Coordinates are simulated, and there is no geocoding or external routing integration.
- Pagination, rate limiting, and production observability/deployment checks are outside this module.
- `psql` migration execution and live development-server probing were not required for the passing integration run; schema behavior was verified through the existing database suite and source inspection.
- Do not use the reset script against the demonstration database without explicit permission.
