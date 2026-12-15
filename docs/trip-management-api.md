# RideDispatch Trip Management API

This document describes the implemented trip endpoints. The API is mounted under `/api` and returns JSON. Authentication uses JWT Bearer tokens; examples use the placeholder `YOUR_JWT_TOKEN` and contain no real credentials.

## Authentication and authorization

Send a verified token in the HTTP header:

```http
Authorization: Bearer YOUR_JWT_TOKEN
```

- `POST /api/trips` requires an authenticated user with role `DISPATCHER`.
- `GET /api/trips` requires authentication. Dispatchers can list all trips; drivers can list only trips whose current `driver_id` matches their authenticated driver profile.
- `GET /api/trips/:id` requires authentication. Dispatchers can retrieve any existing trip; drivers can retrieve only their current assignments or cancelled trips retaining their historical assignment.
- Roles and identity are taken from the verified JWT plus the current database user record. Request-body and query-string role, actor, user, driver, and vehicle values are not trusted.

Missing, malformed, invalid, expired, or userless tokens return the same generic `401` response. A valid token with an insufficient role returns `403` where role authorization applies. A driver requesting an unassigned or another driver’s trip receives the same generic `404` as an unknown trip.

## Common response and error formats

Successful responses use:

```json
{
  "success": true,
  "data": {
    "trip": {}
  }
}
```

List responses use `data.trips` instead of `data.trip`.

Operational validation and authorization errors use:

```json
{
  "success": false,
  "message": "Invalid trip details"
}
```

Implemented trip-related status codes:

| Status | Meaning |
| --- | --- |
| `201` | Trip and its creation activity were committed. |
| `200` | Listing or detail request succeeded. |
| `400` | Invalid creation input, trip ID, status filter, or service date filter. |
| `401` | Missing or invalid authentication. |
| `403` | Authenticated non-dispatcher attempted trip creation. |
| `404` | Trip does not exist or is inaccessible to the authenticated driver. |
| `500` | Unexpected server failure; the response does not expose SQL errors or stack traces. |

## POST `/api/trips`

Creates a new requested trip. Only dispatchers may call this endpoint.

### Request

Required JSON fields:

| Field | Type | Rules |
| --- | --- | --- |
| `pickup` | string | Trimmed, nonblank, maximum 500 characters. |
| `dropoff` | string | Trimmed, nonblank, maximum 500 characters. |
| `passengerCount` | number | Positive integer. |
| `scheduledStart` | string | ISO timestamp with an explicit timezone offset. |
| `estimatedEnd` | string | ISO timestamp with an explicit timezone offset and later than `scheduledStart`. |

Example:

```bash
curl.exe -X POST http://localhost:3000/api/trips `
  -H "Authorization: Bearer YOUR_JWT_TOKEN" `
  -H "Content-Type: application/json" `
  -d '{"pickup":"Colombo Fort","dropoff":"Bambalapitiya","passengerCount":2,"scheduledStart":"2026-12-18T10:00:00+05:30","estimatedEnd":"2026-12-18T11:00:00+05:30"}'
```

The server ignores extra client fields such as `role`, `createdBy`, `actorId`, `driverId`, `vehicleId`, `status`, and `version`. `createdBy` is the authenticated user ID.

### Response

Returns `201` with a generated database ID and unique reference:

```json
{
  "success": true,
  "data": {
    "trip": {
      "id": 4,
      "reference": "TRIP-00000004",
      "pickup": "Colombo Fort",
      "dropoff": "Bambalapitiya",
      "passengerCount": 2,
      "scheduledStart": "2026-12-18T04:30:00.000Z",
      "estimatedEnd": "2026-12-18T05:30:00.000Z",
      "pickupLatitude": 6.9271,
      "pickupLongitude": 79.8612,
      "dropoffLatitude": 6.85,
      "dropoffLongitude": 79.865,
      "driverId": null,
      "vehicleId": null,
      "driver": null,
      "vehicle": null,
      "status": "REQUESTED",
      "version": 1,
      "createdBy": 1,
      "assignedAt": null,
      "startedAt": null,
      "completedAt": null,
      "cancelledAt": null,
      "createdAt": "2026-12-14T00:00:00.000Z",
      "updatedAt": "2026-12-14T00:00:00.000Z"
    }
  }
}
```

The exact generated IDs, reference, and timestamps vary by database state. Every creation inserts the trip and a `CREATED` row in `trip_activity` in one transaction. The activity records the authenticated actor, `to_status: REQUESTED`, and JSON details indicating simulated coordinates. If either insert fails, both operations roll back and the client is released.

Coordinates are deterministic placeholders (`6.9271,79.8612` for pickup and `6.8500,79.8650` for dropoff). They are simulated values, not geocoding results and not a claim about the supplied locations.

## GET `/api/trips`

Lists permitted trips in ascending `scheduledStart`, then ascending trip ID order. The response includes the safe trip fields shown above, plus safe assigned driver and vehicle details when present:

```json
"driver": { "id": 7, "fullName": "Demo Driver" },
"vehicle": { "id": 2, "registrationNumber": "DEMO-002", "vehicleType": "Van" }
```

Drivers never receive unassigned trips or trips assigned to another driver. A cancelled trip that had an assignment retains its historical `driver_id` and remains visible read-only to that driver; a cancelled trip that was never assigned remains hidden. This restriction is applied in the parameterized SQL predicate, not after fetching an unrestricted result set.

### Query filters

Both filters are optional and may be combined:

- `status`: one of `REQUESTED`, `ASSIGNED`, `IN_PROGRESS`, `COMPLETED`, or `CANCELLED`.
- `date`: a real calendar date in strict `YYYY-MM-DD` format.

The date is interpreted as a service date in `Asia/Colombo`. The query uses the half-open interval `[date at 00:00, next date at 00:00)`, so a trip at the next local midnight belongs to the next service date. Example:

```bash
curl.exe "http://localhost:3000/api/trips?status=ASSIGNED&date=2026-12-16" `
  -H "Authorization: Bearer YOUR_JWT_TOKEN"
```

Successful response:

```json
{
  "success": true,
  "data": {
    "trips": []
  }
}
```

No permitted matches produce `200` with an empty array.

## GET `/api/trips/:id`

Retrieves one trip by positive integer ID. Ownership is enforced in the database query using the authenticated driver profile ID. A guessed ID therefore cannot reveal another driver’s trip: both nonexistent and inaccessible trips return:

```json
{
  "success": false,
  "message": "Trip not found"
}
```

Example:

```bash
curl.exe http://localhost:3000/api/trips/4 `
  -H "Authorization: Bearer YOUR_JWT_TOKEN"
```

Invalid IDs such as `0`, negative values, or non-numeric strings return `400` with `Invalid trip ID`.

## Related authentication example

Obtain a token through the existing login API, then use the returned token in the trip examples. Do not place real passwords or tokens in source control or documentation.

```bash
curl.exe -X POST http://localhost:3000/api/auth/login `
  -H "Content-Type: application/json" `
  -d '{"username":"dispatcher1","password":"DEMO_PASSWORD"}'
```

## Verification

Run from `backend` in Windows PowerShell:

```powershell
npm.cmd run test:trips
npm.cmd run test:db
npm.cmd test
```

Verified on 2026-12-14 against the isolated local `ride_dispatch_test` database:

- `npm.cmd run test:trips`: **13 passed, 0 failed**.
- `npm.cmd run test:db`: **13 passed, 0 failed**.
- `npm.cmd test`: **30 passed, 0 failed**.

## Known limitations

- Assignment, reassignment, cancellation, start, and completion are implemented by the workflow APIs documented in `docs/api.md`.
- Pagination, rate limiting, and standalone assignment-history retrieval are not implemented.
- Coordinates are simulated placeholders; no geocoding or route estimation is performed.
- Trip creation is dispatcher-only; driver start and completion are implemented for the currently assigned driver.
- The documented response timestamps are illustrative ISO output examples; actual values are generated by PostgreSQL.
