# Driver Assignment Integration Testing

## Test setup

The assignment suite in `backend/assignment-tests/assignment.integration.js` uses `node:test`, `node:assert/strict`, Supertest, and the isolated PostgreSQL database configured only by `TEST_DATABASE_URL`. The helper verifies the connected database is local `ride_dispatch_test`, commits deterministic fixtures before each test, and cleans the application tables after each test. The demonstration database is never modified. Tests run serially except for the deliberately concurrent request cases.

Fixtures use valid driver/designated-vehicle pairs and direct trip rows because assignment is the feature under test. No assignment or lifecycle API is used to prepare fixtures.

## Results

Executed from `backend` on 2026-12-14:

| Command | Result |
| --- | --- |
| `npm.cmd run test:assignment` | **12 passed, 0 failed** |
| `npm.cmd run test:db` | **13 passed, 0 failed** |
| `npm.cmd test` | **53 passed, 0 failed** |

## Scenario matrix

| ID | Preconditions | Action | Expected result | Actual result | Status |
| --- | --- | --- | --- | --- | --- |
| ASSIGN-01 | Seeded requested trip and dispatcher | Assign driver1 while supplying spoofed vehicle, actor, and role fields | Designated vehicle is derived from driver1; status becomes `ASSIGNED`, version increments, and history/activity use the authenticated actor | Assignment succeeded with driver1’s vehicle and correct audit rows | PASS |
| ASSIGN-02 | Seeded capacity and availability data | Assign a trip exceeding capacity, to an unavailable driver, and to an unavailable vehicle | `409` with explicit reason codes | Capacity, driver, and vehicle rejection reasons matched | PASS |
| ASSIGN-03 | Existing assigned booking for driver1 | Assign overlapping and back-to-back trips | Overlap rejected; half-open back-to-back interval accepted | Results matched | PASS |
| ASSIGN-04 | Initially assigned trip | Reassign from driver1 to driver2 | Old/new IDs recorded; version increments; old slot becomes eligible | Reassignment succeeded and driver1’s slot was released | PASS |
| ASSIGN-05 | Assigned trip with original reservation | Reassign to unavailable driver2 | `409`; original driver, vehicle, status, version, and history remain unchanged | Original reservation and one history row remained intact | PASS |
| ASSIGN-06 | Assigned trip at version 2 | Submit stale version and same-driver reassignment | Stale request returns `409` with current version; same-driver request is rejected without audit/version change | Both behaviors matched | PASS |
| ASSIGN-07 | Direct trips in `IN_PROGRESS`, `COMPLETED`, and `CANCELLED` states | Attempt assignment | Each returns `409` with current state details | All three were rejected | PASS |
| ASSIGN-08 | Authenticated dispatcher | Send invalid trip IDs, driver IDs, versions, and fractional values | `400` validation responses | All cases returned `400` | PASS |
| ASSIGN-09 | Dispatcher and driver tokens | Use nonexistent driver, missing token, and driver token | `404`, `401`, and `403` respectively | Responses matched | PASS |
| ASSIGN-10 | Requested trip; audit method forced to fail | Fail activity insertion after trip update | Transaction returns generic `500` and rolls back update/history | Trip remained requested, version 1, unassigned, with no history | PASS |
| ASSIGN-11 | Two overlapping requested trips; two dispatcher sessions | Send genuinely concurrent assignments to the same driver | Exactly one succeeds; the other conflicts; no partial state | One `200`, one `409`; one assigned trip and one requested trip persisted | PASS |
| ASSIGN-12 | One requested trip; two dispatcher sessions; same expected version | Send concurrent updates to the same trip | Exactly one succeeds; the other is stale; one audit history row exists | One `200`, one `409`; final version 2 and one history row persisted | PASS |

## Transaction and concurrency safeguards

Each mutation uses one dedicated PostgreSQL client and one transaction. The target trip is locked first with `SELECT ... FOR UPDATE`. Driver rows are then locked by ascending driver ID, followed by vehicle rows by ascending vehicle ID, including old and new resources where present. This deterministic order reduces deadlocks for competing assignments. Eligibility is rechecked with the transaction client against the persisted schedule and passenger count, excluding only the locked target trip during reassignment.

The update, assignment history, and trip activity inserts commit together. Any failure rolls back all three. PostgreSQL exclusion constraints remain the final scheduling safeguard; SQLSTATE `23P01` is translated to an HTTP `409` conflict. Expected-version checks protect stale updates after the trip lock is acquired.

## Limitations

Assignment and reassignment are implemented here. Cancellation, start, completion, and activity retrieval are covered by `trip-workflow.integration.js`; pagination and frontend workflows remain outside this feature. The service does not reserve a driver during the read-only eligibility preview; only the assignment transaction establishes the reservation.
