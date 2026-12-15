# RideDispatch backend API

Base URL: `/api`. JSON responses use `{ "success": true, "data": ... }`; operational failures use `{ "success": false, "message": "...", "details"?: ... }`.

## Conventions

- Protected endpoints require `Authorization: Bearer <JWT>`. JWTs are HS256 tokens with `sub` and numeric `userId`; expiry is configured by `JWT_EXPIRES_IN`.
- Response timestamps are ISO-8601 values representing PostgreSQL `timestamptz` instants. Request timestamps must include an explicit offset, for example `2026-12-16T10:00:00+05:30`.
- Trip `date` filters are service dates in `Asia/Colombo`, using `[00:00, next-day 00:00)` boundaries. In URL query strings, encode the plus sign in an offset as `%2B` (for example `start=2026-12-16T10:00:00%2B05:30`).
- Scheduling uses half-open intervals `[scheduledStart, estimatedEnd)`: an end at 11:00 does not overlap a next start at 11:00. Active reservations are `ASSIGNED` and `IN_PROGRESS` only.
- Assignment and transition mutations require the current positive integer `version`. A stale version returns `409` with `details.currentVersion`; refresh the trip and eligibility preview before retrying. Eligibility is read-only and must be refreshed after a conflict.
- Trip coordinates are deterministic simulated values assigned by the server; client coordinate fields are ignored.

## Health

### `GET /health`

Authentication: none.

Success `200`:

```json
{ "success": true, "message": "RideDispatch API is running" }
```

### `GET /health/db`

Authentication: none. Executes `SELECT 1`.

Success `200`: `{ "success": true, "message": "Database connection is healthy" }`.

Failure `503`: `{ "success": false, "message": "Database connection is unavailable" }`.

## Authentication

### `POST /auth/login`

Authentication: none. Body:

```json
{ "username": "dispatcher1", "password": "<password>" }
```

Success `200`:

```json
{
  "success": true,
  "data": {
    "token": "<jwt>",
    "user": { "id": 1, "fullName": "Demo Dispatcher One", "username": "dispatcher1", "role": "DISPATCHER", "driverId": null }
  }
}
```

`400` invalid/missing fields; `401` invalid username or password. Password hashes and plaintext passwords are never returned.

### `GET /auth/me`

Authentication: dispatcher or driver.

Success `200`: `{ "success": true, "data": { "user": { "id": 1, "fullName": "...", "username": "...", "role": "DISPATCHER", "driverId": null } } }`.

`401` missing, malformed, invalid, expired, or userless JWT.

## Driver eligibility

### `GET /drivers`

Authentication: dispatcher only. Required query parameters: `start`, `end` (offset-aware ISO timestamps), `passengers` (positive integer). Optional `excludeTripId` must identify an `ASSIGNED` trip whose schedule and passenger count exactly match the query; it excludes only that trip from conflict checks for reassignment preview.

Success `200` (shape):

```json
{
  "success": true,
  "data": { "drivers": [{
    "driverId": 1, "fullName": "Demo Driver One",
    "vehicle": { "id": 1, "registrationNumber": "DEMO-001", "vehicleType": "SEDAN", "capacity": 2 },
    "driverOperationallyAvailable": true, "vehicleOperationallyAvailable": true,
    "eligible": true, "eligibilityStatus": "ELIGIBLE", "ineligibilityReasons": []
  }] }
}
```

Ineligible reasons include `DRIVER_UNAVAILABLE`, `VEHICLE_UNAVAILABLE`, `INSUFFICIENT_CAPACITY`, `DRIVER_BOOKED`, and `VEHICLE_BOOKED`; booking reasons include safe conflicting trip IDs, references, and intervals. `400` covers malformed intervals, passenger counts, IDs, or invalid `excludeTripId`; `401` unauthenticated; `403` non-dispatcher. This endpoint does not reserve resources.

## Trips

### `POST /trips`

Authentication: dispatcher only. Body:

```json
{ "pickup": "Colombo Fort", "dropoff": "Airport", "passengerCount": 2,
  "scheduledStart": "2026-12-16T10:00:00+05:30", "estimatedEnd": "2026-12-16T11:00:00+05:30" }
```

Success `201`: `{ "success": true, "data": { "trip": <trip> } }`. The trip is `REQUESTED`, version `1`, unassigned, and includes server-simulated coordinates. A `CREATED` activity row is committed atomically with the trip. `400` invalid fields or chronology; `401` unauthenticated; `403` driver.

### `GET /trips`

Authentication: dispatcher sees all trips; driver sees only current assignments. Optional query parameters: `status` in `REQUESTED|ASSIGNED|IN_PROGRESS|COMPLETED|CANCELLED`, and real `date` in `YYYY-MM-DD` interpreted in `Asia/Colombo`.

Success `200`: `{ "success": true, "data": { "trips": [<trip>] } }`. Results sort by scheduled start then ID. `400` invalid filters; `401` invalid/missing JWT.

### `GET /trips/:id`

Authentication: dispatcher sees any existing trip; driver sees a trip whose current assignment belongs to that driver, including a previously assigned `CANCELLED` trip. Never-assigned cancelled trips and trips assigned to another driver remain hidden. Path `id` is a positive integer.

Success `200`: `{ "success": true, "data": { "trip": <trip> } }`. `400` malformed ID; `401` unauthenticated; `404` unknown, unassigned, or another driver’s trip (non-disclosing ownership behavior).

Trip fields are `id`, `reference`, `pickup`, `dropoff`, `passengerCount`, `scheduledStart`, `estimatedEnd`, simulated coordinate fields, `driverId`, `vehicleId`, nested `driver`/`vehicle` or `null`, `status`, `version`, `createdBy`, lifecycle timestamps, `createdAt`, and `updatedAt`.

### `POST /trips/:id/assign`

Authentication: dispatcher only. Body: `{ "driverId": 1, "version": 1 }`.

Success `200`: `{ "success": true, "data": { "trip": <trip with status ASSIGNED> } }`. The vehicle is derived from the driver’s designated vehicle; client vehicle, actor, role, and other fields are not trusted. `REQUESTED` becomes `ASSIGNED`; `ASSIGNED` becomes a reassignment. Each success increments `version`, writes assignment history, and writes activity.

`400` invalid ID/body; `401` unauthenticated; `403` driver; `404` unknown trip/driver; `409` stale version, terminal/non-assignable state, same-driver assignment, insufficient capacity, unavailable resources, overlap, or exclusion-constraint conflict. Failed mutations roll back trip, history, activity, and reservations.

### `POST /trips/:id/transition`

Authentication: dispatcher for `CANCELLED`; the assigned driver only for `IN_PROGRESS` and `COMPLETED`. Body: `{ "status": "IN_PROGRESS", "version": 2 }`.

Success `200`: `{ "success": true, "data": { "trip": <trip> } }`. Allowed transitions are `REQUESTED→CANCELLED`, `ASSIGNED→IN_PROGRESS`, `ASSIGNED→CANCELLED`, and `IN_PROGRESS→COMPLETED`. Cancellation of an assigned trip preserves historical `driverId` and `vehicleId`, releases its scheduling reservation because only `ASSIGNED` and `IN_PROGRESS` trips reserve resources, records a `RELEASED` assignment-history row, and writes the old resources into cancellation activity details. The cancelled trip remains readable only by that historical assigned driver and the dispatcher. Every successful transition increments version and writes activity.

`400` invalid ID/body; `401` missing/invalid JWT; `403` wrong role; `404` driver does not own the trip; `409` stale version or invalid/terminal transition. `COMPLETED→IN_PROGRESS` is rejected.

### `GET /trips/:id/activity`

Authentication: dispatcher for any existing trip; driver only for a currently assigned own trip or a cancelled trip whose preserved historical assignment belongs to that driver.

Success `200`:

```json
{ "success": true, "data": { "activities": [{
  "id": 1, "eventType": "ASSIGNED", "fromStatus": "REQUESTED", "toStatus": "ASSIGNED",
  "actorId": 1, "actor": { "id": 1, "fullName": "Demo Dispatcher One", "role": "DISPATCHER" },
  "createdAt": "2026-12-16T04:30:00.000Z", "details": {}
}] } }
```

Events are chronological by `createdAt`, then ID. `400` malformed ID; `401` invalid/missing JWT; `404` unknown or unauthorized driver target. Credentials are not included.

## Error contract

Unknown or unexpected failures return generic `500 Internal server error`; operational `400`, `401`, `403`, `404`, `409`, and `503` responses expose only safe messages and explicitly supported details.
