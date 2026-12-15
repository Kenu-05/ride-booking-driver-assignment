# Trip Management Integration Testing

## Scope and test architecture

The trip-management suite uses `node:test`, `node:assert/strict`, Supertest, and the real PostgreSQL database named `ride_dispatch_test`. It sets `NODE_ENV=test`, so the application pool uses `TEST_DATABASE_URL`; it never falls back to `DATABASE_URL`. The shared database helper verifies the database name and local target before changing data.

Each test starts from a committed deterministic seed, adds committed assigned-trip fixtures for driver ownership scenarios, and cleans the six application tables in a final transaction. API requests therefore see fixture data through normal application pool connections. Tests run serially with `--test-concurrency=1` to avoid shared test-database interference. No demonstration database is modified.

The fixture includes the three demonstration `REQUESTED` trips plus three assigned trips: one for driver1, one for driver2, and one crossing the Asia/Colombo service-date boundary. The assigned records are inserted directly with valid driver/vehicle pairs because this suite focuses on trip-management reads and creation; assignment APIs are covered by `assignment.integration.js`.

## Test results

Executed from `backend` on 2026-12-14:

| Command | Result |
| --- | --- |
| `npm.cmd run test:trips` | **13 passed, 0 failed** |
| `npm.cmd run test:db` | **13 passed, 0 failed** |
| `npm.cmd test` | **30 passed, 0 failed** |

## Coverage matrix

All rows below were executed by `npm.cmd run test:trips` and passed.

| ID | Preconditions | Action | Expected result | Actual result | Status |
| --- | --- | --- | --- | --- | --- |
| TRIP-01 | Seeded dispatcher; clean fixture | Dispatcher creates a valid trip | `201`; generated reference; `REQUESTED`, version 1, null assignment; persisted `CREATED` activity has the dispatcher actor and timestamp | Observed exactly | PASS |
| TRIP-02 | Authenticated dispatcher | Omit or blank required fields | `400` validation response | All cases returned `400` | PASS |
| TRIP-03 | Authenticated dispatcher | Send passenger counts `0`, `-1`, and `1.5` | `400` for every case | All returned `400` | PASS |
| TRIP-04 | Authenticated dispatcher | Send invalid, timezone-less, and reversed timestamps | `400` for every case | All returned `400` | PASS |
| TRIP-05 | Seeded driver and dispatcher | Create without JWT and as driver | Missing auth `401`; driver `403` | Both responses matched | PASS |
| TRIP-06 | Authenticated dispatcher | Supply client `role`, actor, creator, driver, vehicle, status, and version fields | Server uses authenticated dispatcher; ignores spoofed fields; creates requested unassigned version 1 trip | Persisted response matched authenticated identity and defaults | PASS |
| TRIP-07 | Authenticated dispatcher; activity method forced to fail | Insert trip, then fail activity insertion | `500`; entire transaction rolls back | Response was generic `500`; trip count was unchanged | PASS |
| TRIP-08 | Three seeded and three assigned trips | Dispatcher lists trips | All permitted trips returned in deterministic scheduled-time order | Six trips returned in order | PASS |
| TRIP-09 | Assigned fixtures on two dates | Filter by status, date, and both | Correct status/date intersections | `ASSIGNED=3`, `2026-12-16=5`, combined `=2` | PASS |
| TRIP-10 | Fixture crosses midnight in Asia/Colombo | Query adjacent service dates | Half-open local-day boundaries include it only on its start service date | Included on Dec 16, excluded on Dec 17 | PASS |
| TRIP-11 | Driver1 has one assigned fixture and no historical cancellation | Driver lists trips | Only currently assigned driver1 trip is returned | Exactly driver1’s trip returned | PASS; cancelled-history visibility is covered by WORKFLOW-02 |
| TRIP-12 | Driver1, driver2, and requested fixtures | Driver retrieves own, other-driver, and unassigned trips | Own trip `200`; inaccessible trips generic `404` | All responses matched | PASS |
| TRIP-13 | Authenticated dispatcher | Request nonexistent/invalid IDs and invalid filters | Generic `404` for nonexistent; `400` for malformed IDs/status/date | All responses matched | PASS |

## Boundaries and future coverage

These are database-backed API integration tests, not unit tests. They verify the Express application, authentication/authorization middleware, repositories, service transactions, and PostgreSQL state together. Assignment/reassignment and lifecycle concurrency are covered by the assignment and workflow suites; pagination remains future work. Direct fixture insertion is intentionally limited to test setup.
