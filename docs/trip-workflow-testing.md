# Trip Workflow Integration Testing

## Test setup

The workflow suite in `backend/workflow-tests/trip-workflow.integration.js` uses `node:test`, `node:assert/strict`, Supertest, and the isolated PostgreSQL database configured only by `TEST_DATABASE_URL`. The helper verifies local `ride_dispatch_test`, commits deterministic fixtures before each test, and cleans application tables afterward. The demonstration database is never modified. Tests run serially except for the two deliberate concurrent HTTP request scenarios.

## Results

Executed from `backend` on 2026-12-14:

| Command | Result |
| --- | --- |
| `npm.cmd run test:workflow` | **11 passed, 0 failed** |
| `npm.cmd run test:assignment` | **12 passed, 0 failed** |
| `npm.cmd run test:db` | **13 passed, 0 failed** |
| `npm.cmd test` | **65 passed, 0 failed** |

## Scenario matrix

| ID | Preconditions | Action | Expected result | Actual result | Status |
| --- | --- | --- | --- | --- | --- |
| WORKFLOW-01 | Seeded requested trip and dispatcher | Cancel requested trip | `200`, `CANCELLED`, version increment, cancellation timestamp, no release history | Observed; no assignment history created | PASS |
| WORKFLOW-02 | Assigned trip with driver1/vehicle1 | Dispatcher cancels it | Historical IDs remain, release history and cancellation activity are recorded, scheduling slot is released, driver1 can read the cancelled history, other drivers cannot, availability flags remain unchanged | All persisted state, ownership, visibility, activity, and availability assertions passed | PASS |
| WORKFLOW-03 | Assigned trip | Assigned driver starts, then completes | `IN_PROGRESS`/`COMPLETED`, timestamps, versions, and actor-specific events | All lifecycle fields and `STARTED`/`COMPLETED` events matched | PASS |
| WORKFLOW-04 | Assigned trip owned by driver1 | Dispatcher starts/completes, driver cancels, and driver2 starts/completes | Forbidden roles return `403`; other driver receives non-disclosing `404`; owner succeeds | Responses matched | PASS |
| WORKFLOW-05 | Requested, assigned, in-progress, completed, and cancelled fixtures | Attempt invalid or terminal transitions | Invalid transitions return `409` | All invalid-state cases returned `409` | PASS |
| WORKFLOW-06 | Requested trip at version 1 | Submit version 2 cancellation | `409` with safe current version; no persisted changes | State remained identical | PASS |
| WORKFLOW-07 | Assigned trip; activity insert forced to fail | Cancel after update begins | Generic `500`; status, assignment, version, and history roll back | Full rollback verified | PASS |
| WORKFLOW-08 | Seeded CREATED activity; assigned driver starts | Dispatcher, assigned driver, and other driver request timeline | Dispatcher/owner can read safe chronological events; other driver gets `404`; no credentials exposed | `CREATED`, `ASSIGNED`, `STARTED` ordered correctly and access matched | PASS |
| WORKFLOW-09 | Authenticated and unauthenticated callers | Request missing/invalid auth and IDs | `401` and `400` as appropriate | All responses matched | PASS |
| WORKFLOW-10 | Assigned trip; dispatcher and assigned driver use separate HTTP requests | Concurrent cancellation and start with same version | At most one succeeds; final state is consistent | Exactly one succeeded; final version/state was consistent | PASS |
| WORKFLOW-11 | Assigned trip; dispatcher reassignment and current driver start run concurrently | Competing reassignment/start requests | At most one succeeds; final owner/status pair is consistent | Exactly one succeeded; persisted owner and vehicle matched final state | PASS |

## Transaction and ownership behavior

Each transition uses one dedicated client and transaction, locks the trip with `SELECT ... FOR UPDATE`, checks trusted authenticated ownership/role, verifies the expected version, updates lifecycle fields, writes release history when needed, and inserts activity before commit. A failed audit insert rolls back the mutation and all audit writes. Drivers cannot access another driver’s transition target or activity timeline. Assignment/reassignment remains a separate transactional endpoint and is covered by the assignment suite.

## Limitations

There are no cancellation/start/completion API concurrency controls beyond row locking and version checks, no activity pagination, and no activity mutation endpoint. Completed trips retain their driver/vehicle association for historical detail; cancelled assigned trips retain their historical assignment IDs while remaining excluded from active scheduling constraints. Frontend behavior remains out of scope.
