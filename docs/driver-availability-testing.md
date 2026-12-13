# Driver Availability Integration Testing

## Test setup

The suite in `backend/driver-tests/driver-availability.integration.js` uses `node:test`, `node:assert/strict`, Supertest, and the real local PostgreSQL database configured by `TEST_DATABASE_URL`. The test helper verifies the connected database is `ride_dispatch_test`, commits deterministic fixtures before API calls, and cleans the application tables after each test. The demonstration database is never used. Tests run serially with `--test-concurrency=1`.

The seeded driver/vehicle pairs are used as valid fixtures. Additional assigned, in-progress, completed, and cancelled trips are inserted directly only where needed to test availability; no assignment API is introduced.

## Results

Executed from `backend` on 2026-12-14:

| Command | Result |
| --- | --- |
| `npm.cmd run test:drivers` | **11 passed, 0 failed** |
| `npm.cmd run test:db` | **13 passed, 0 failed** |
| `npm.cmd test` | **41 passed, 0 failed** |

## Scenario matrix

| ID | Preconditions | Action | Expected result | Actual result | Status |
| --- | --- | --- | --- | --- | --- |
| DRV-01 | Demo drivers and vehicles seeded | Dispatcher requests a two-passenger time window | All drivers returned; available designated pairs are eligible; driver3 reports operational unavailability | Three drivers returned; driver1/2 eligibility and driver3 reason matched | PASS |
| DRV-02 | Seeded capacities 2, 4, and 6 | Request five passengers | Drivers whose vehicles cannot carry five report `INSUFFICIENT_CAPACITY` | Driver1 and driver2 reported the reason | PASS |
| DRV-03 | Directly mark driver1 and vehicle2 unavailable | Request normal two-passenger window | Driver and vehicle operational checks produce separate reason codes | `DRIVER_UNAVAILABLE` and `VEHICLE_UNAVAILABLE` returned | PASS |
| DRV-04 | Assigned driver1/vehicle1 trip overlaps 10:00–11:00 | Preview 10:30–11:30 and then 11:00–12:00 | Active overlap is rejected; half-open back-to-back interval is eligible; conflicts include safe reference/interval | Overlap returned `DRIVER_BOOKED` and `VEHICLE_BOOKED`; back-to-back was eligible | PASS |
| DRV-05 | Completed, cancelled, and `IN_PROGRESS` fixtures | Preview an overlapping window | Completed/cancelled trips do not reserve slots; `IN_PROGRESS` does | Driver1 remained eligible; driver2 reported an active booking | PASS |
| DRV-06 | Valid assigned trip with matching schedule/passengers | Supply `excludeTripId` during the same preview | Only the validated target is excluded from conflict checks | Target driver became eligible | PASS |
| DRV-07 | Requested, missing, and mismatched exclusion candidates | Supply invalid or mismatched `excludeTripId` values | Request is rejected with `400`; no unvalidated trip is excluded | All cases returned `400` | PASS |
| DRV-08 | All drivers marked unavailable | Request normal availability preview | Every driver is returned as ineligible with explicit reasons | All three returned with nonempty reason arrays | PASS |
| DRV-09 | Dispatcher token | Send invalid timestamps, reversed interval, and zero/negative/fractional passengers | Validation returns `400` | All cases returned `400` | PASS |
| DRV-10 | Dispatcher and driver tokens | Request endpoint without auth and as driver | Missing auth `401`; driver `403` | Both responses matched | PASS |
| DRV-11 | Clean committed test fixture | Compare trip state before and after a preview | Read-only request changes no persisted records | Trip IDs, statuses, assignments, and versions were unchanged | PASS |

## Isolation and limitations

Eligibility is evaluated from current driver/vehicle flags and active trip records. The service accepts an optional PostgreSQL client so a future transactional assignment service can recheck the same rules inside its transaction. The current endpoint does not reserve a slot or assign a driver, and concurrent assignment race handling remains the responsibility of the future mutation transaction. No frontend, assignment mutation, reassignment mutation, cancellation, or lifecycle API is tested here.
