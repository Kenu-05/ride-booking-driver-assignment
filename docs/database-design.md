# RideDispatch Database Design

## Schema purpose

The PostgreSQL 15 schema supports role-based ride dispatching, fixed driver/vehicle assignments, scheduled trips, conflict-free active bookings, and audit history. All timestamps use `timestamptz`; PostgreSQL stores them as instants and renders them according to the client session timezone.

## Tables

### `users`

Stores login identities and shared profile data. `role` is constrained to `DISPATCHER` or `DRIVER`. Dispatchers and drivers share this table because authentication identity, username, password hash, and timestamps are common concerns; the `drivers` table contains driver-specific operational data.

### `vehicles`

Stores fleet records, including unique registration numbers, vehicle type, positive passenger capacity, and operational availability.

### `drivers`

Maps a driver user to one designated vehicle. Both `user_id` and `vehicle_id` are unique, so the current model intentionally assumes one driver owns one active designation and one vehicle belongs to one driver. `is_available` represents operational availability, not a complete scheduling decision.

### `trips`

Stores ride requests and their lifecycle. The generated `reference` is unique and derived from the identity `id`. Pickup/dropoff coordinates are simulated `numeric(9,6)` values. `driver_id` and `vehicle_id` are nullable for unassigned requests.

The table enforces:

- positive passenger counts and versions;
- `estimated_end > scheduled_start`;
- valid trip statuses: `REQUESTED`, `ASSIGNED`, `IN_PROGRESS`, `COMPLETED`, and `CANCELLED`;
- both resource IDs null or both non-null;
- `REQUESTED` trips unassigned;
- non-requested, non-cancelled trips assigned;
- the assigned `(driver_id, vehicle_id)` pair exists in `drivers`.

`version` is intended for optimistic stale-update protection. An update should include the version it read, for example `WHERE id = $1 AND version = $2`, then increment `version` only when one row was updated. A zero-row update indicates a stale client or missing trip.

### `assignment_history`

Records assignment changes with old/new driver and vehicle IDs, an action, actor, and timestamp. It is append-oriented audit data and is not populated by the demonstration seed.

### `trip_activity`

Records trip events and optional status transitions. `details` is JSONB for event-specific metadata. `actor_id` identifies the user responsible for the event.

## Composite assignment relationship

The foreign key on `trips` is deliberately composite:

```sql
FOREIGN KEY (driver_id, vehicle_id)
REFERENCES drivers (id, vehicle_id)
```

This prevents a trip from combining driver 1 with vehicle 2 when driver 1 is designated vehicle 1. The additional `UNIQUE (id, vehicle_id)` on `drivers` supplies the referenced composite key.

## Availability versus scheduling availability

`drivers.is_available` and `vehicles.is_available` describe operational readiness: for example, a driver may be offline, on leave, or a vehicle may be unavailable for maintenance. The exclusion constraints answer a different question: whether a resource is already booked during a time interval. Application services should check operational flags and scheduling conflicts together; the database does not infer operational availability from the trip schedule.

## Time intervals and exclusion constraints

Trips in `ASSIGNED` or `IN_PROGRESS` status with a driver participate in the driver exclusion constraint. The equivalent vehicle constraint protects vehicles. Both use `tstzrange(scheduled_start, estimated_end, '[)')`.

The half-open interval includes the start and excludes the end:

- `10:00–11:00` and `10:30–11:30` overlap and are rejected for the same active resource.
- `10:00–11:00` and `11:00–12:00` touch but do not overlap, so back-to-back bookings are accepted.
- A cancelled trip is excluded from the partial exclusion constraints, so its slot can be reused.

`btree_gist` supplies GiST equality support for the integer driver and vehicle IDs. This is stronger than an application-only availability check because PostgreSQL enforces the rule under concurrent writes as well.

## Application and test databases

- `DATABASE_URL` is used by the application pool and demonstration seed/reset scripts.
- `TEST_DATABASE_URL` is used exclusively by automated database tests and must target local `ride_dispatch_test`.
- Test setup verifies both the URL target and `current_database()`/local server address before truncating test tables.
- Test fixtures truncate all six application tables with `RESTART IDENTITY`, seed deterministic data, run inside a transaction, and roll back during cleanup.
- The demonstration database is not used by `test:db`.

## Pooling, seed data, and reset

The application exports a shared `pg.Pool` with a five-second connection timeout and an unexpected-pool-error handler. Seed logic is reusable through `seedDemoData(client)` and uses parameterized statements, `RETURNING`, bcrypt hashes, and stable demo markers to avoid duplicate records.

The reset command is intentionally guarded. It accepts only local `ride_dispatch` or `ride_dispatch_test`, verifies the connected database, requires an interactive confirmation, truncates all six tables with identity restart, and reseeds on the same client in one transaction. It rolls back on failure and does not provide destructive reset functionality for arbitrary databases.

## Windows PowerShell commands

Run from `backend` unless noted otherwise. Use placeholders only; do not paste credentials into documentation or source control.

```powershell
# From the repository root: apply the migration to the configured application database.
psql $env:DATABASE_URL -f ..\database\migrations\001_initial_schema.sql

# Seed demonstration data using the application DATABASE_URL.
npm.cmd run db:seed

# Safely reset a specifically approved local database; interactive confirmation is required.
npm.cmd run db:reset

# Run database integration tests against the isolated test database.
$env:TEST_DATABASE_URL = "postgresql://<username>:<password>@localhost:5432/ride_dispatch_test"
npm.cmd run test:db
```

## Design assumptions and limitations

- Driver-to-vehicle assignment is fixed and one-to-one; reassignment history does not itself change the current `drivers` designation.
- Roles and statuses use text plus `CHECK` constraints rather than PostgreSQL enum types.
- `updated_at` columns have defaults but no database trigger; application update paths must maintain them.
- Lifecycle timestamps are nullable and application-managed; the schema does not enforce every status-to-timestamp transition.
- Assignment-history old/new driver and vehicle columns have individual foreign keys, not pair validation.
- `action` and `event_type` are intentionally extensible text values.
- The schema prevents overlapping active bookings but does not implement API authorization, service-layer state transitions, or concurrency-specific application behavior.
