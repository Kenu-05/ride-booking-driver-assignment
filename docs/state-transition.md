# RideDispatch Trip State Transitions

The diagram reflects the implemented transition rules. Assignment and reassignment use the existing `POST /api/trips/:id/assign` endpoint; lifecycle changes use `POST /api/trips/:id/transition`.

```mermaid
stateDiagram-v2
    [*] --> REQUESTED

    REQUESTED --> ASSIGNED: dispatcher assigns
    REQUESTED --> CANCELLED: dispatcher cancels

    ASSIGNED --> ASSIGNED: dispatcher reassigns
    ASSIGNED --> IN_PROGRESS: assigned driver starts
    ASSIGNED --> CANCELLED: dispatcher cancels / releases assignment

    IN_PROGRESS --> COMPLETED: assigned driver completes

    COMPLETED --> [*]
    CANCELLED --> [*]
```

Rules:

- `REQUESTED` cannot transition directly to `IN_PROGRESS` or `COMPLETED`.
- `ASSIGNED` cannot transition directly to `COMPLETED`.
- `IN_PROGRESS`, `COMPLETED`, and `CANCELLED` cannot be cancelled or reassigned through the assignment workflow.
- Cancellation of an assigned trip preserves its historical driver and vehicle IDs, records a `RELEASED` assignment-history row, and preserves the old assignment in cancellation activity details. Because cancelled trips do not participate in active booking constraints, the driver and vehicle scheduling slot is released immediately.
- Every successful mutation increments `version` and records a timestamped activity event.
- `STARTED` is the activity event for the `ASSIGNED` → `IN_PROGRESS` transition; `COMPLETED` and `CANCELLED` use matching event types.
