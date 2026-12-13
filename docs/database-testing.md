# RideDispatch Database Testing

## Scope and setup

These are database-level integration tests. They execute real parameterized PostgreSQL queries against the local database named `ride_dispatch_test` using `TEST_DATABASE_URL` exclusively. The helper rejects missing, remote, non-PostgreSQL, or incorrectly named targets and verifies the connected database before modifying rows.

Each test obtains a client from a dedicated pool, starts a transaction, truncates the six application tables, reseeds deterministic fixtures through the existing `seedDemoData(client)` function, and rolls back during cleanup. Expected failures use savepoints so PostgreSQL’s aborted-transaction state is cleared before the test continues. Pools and clients are always closed.

The demonstration database is never used by `test:db`.

## Test command and observed result

From `backend` in Windows PowerShell:

```powershell
npm.cmd run test:db
```

Observed result on 2026-12-13:

```text
1..13
# tests 13
# pass 13
# fail 0
# cancelled 0
```

All tests below passed. PostgreSQL error-code assertions were exercised against the real migration.

| ID | Preconditions | Action | Expected result | Actual result | Status |
|---|---|---|---|---|---|
| Connectivity/seed | Verified local `ride_dispatch_test`; deterministic seed fixture | Run `SELECT 1`, inspect current database and seeded counts | Test DB is reachable and contains the expected fixture | Connected to `ride_dispatch_test`; expected seed counts verified | PASS |
| DB-01 | Seed fixture and valid dispatcher | Insert trips with passenger counts `0` and `-1` | Reject with check violation `23514` | Both rejected with `23514` | PASS |
| DB-02 | Seed fixture | Insert vehicles with capacities `0` and `-1` | Reject with check violation `23514` | Both rejected with `23514` | PASS |
| DB-03 | Seed fixture | Insert equal and reversed scheduled intervals | Reject because `estimated_end` is not after `scheduled_start`; `23514` | Both rejected with `23514` | PASS |
| DB-04 | Seed fixture | Insert a trip with status `INVALID` | Reject with status check violation `23514` | Rejected with `23514` | PASS |
| DB-05 | Seed driver/vehicle pairs | Assign driver 1 to vehicle 2 | Reject with composite foreign-key violation `23503` | Rejected with `23503` | PASS |
| DB-06 | Seed driver/vehicle pair | Insert a `REQUESTED` trip with assigned resources | Reject with requested-trip check violation `23514` | Rejected with `23514` | PASS |
| DB-07 | Seed driver/vehicle pair | Insert overlapping `ASSIGNED`/`IN_PROGRESS` trips for one driver | Reject with GiST exclusion violation `23P01` | Rejected with `23P01` | PASS |
| DB-08 | Seed driver/vehicle pair | Insert active trips `10:00–11:00` and `11:00–12:00` | Accept both under `[start,end)` semantics | Both inserted | PASS |
| DB-09 | Seed driver/vehicle pair | Cancel an assigned trip, then reuse its interval | Replacement active trip is accepted | Replacement inserted | PASS |
| DB-10 | Seed fixture | Insert trips with versions `0` and `-1` | Reject with version check violation `23514` | Both rejected with `23514` | PASS |
| DB-11 | Seed fixture | Execute `seedDemoData(client, date)` twice more | User, vehicle, driver, trip, and activity counts remain unchanged | Counts remained unchanged | PASS |
| DB-12 | Seed fixture | Attempt an invalid mutation inside a savepoint, roll back, and recount | Original database state remains intact and transaction remains usable | Counts before and after were equal | PASS |

## Test boundaries

These tests validate PostgreSQL schema behavior, transaction recovery, deterministic seed behavior, and database-target safety. They do not validate HTTP routes, authentication, JWT behavior, authorization middleware, service-layer workflows, or repository mapping.

Future API integration tests should exercise those HTTP contracts using Supertest. Future concurrency tests should independently verify competing assignment requests and stale-version races; the exclusion constraints are database-protected, but these tests do not simulate concurrent application requests.

The repository’s normal `npm test` command currently reports zero discovered tests because the database suite is intentionally isolated behind `npm run test:db`. That result is not treated as database test coverage.
