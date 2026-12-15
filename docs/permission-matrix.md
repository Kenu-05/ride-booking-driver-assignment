# RideDispatch Permission Matrix

Authorization is applied after JWT authentication. Authentication populates trusted `req.user` data from the verified token and current PostgreSQL user record. Authorization checks only `req.user.role`; it never trusts roles or IDs from request bodies or query parameters.

## Roles

| Capability | Dispatcher | Driver | Status |
|---|---:|---:|---|
| Log in | Yes | Yes | Implemented: `POST /api/auth/login` |
| Read own safe profile | Yes | Yes | Implemented: `GET /api/auth/me` |
| Manage users and driver profiles | Yes | No | Planned; API not implemented |
| Manage vehicles | Yes | No | Planned; API not implemented |
| Create trips | Yes | No | Implemented: `POST /api/trips` |
| View all trips | Yes | No | Implemented: `GET /api/trips` |
| View assigned trips | No | Yes, own current assignments and historically assigned cancelled trips only | Implemented: `GET /api/trips` |
| View a trip by ID | Yes, any existing trip | Yes, own current assignments plus historically assigned cancelled trips | Implemented: `GET /api/trips/:id` |
| Preview driver eligibility | Yes | No | Implemented: `GET /api/drivers?start=&end=&passengers=`; read-only |
| Assign or reassign drivers and vehicles | Yes | No | Implemented: `POST /api/trips/:id/assign` |
| Start an assigned trip | No | Yes, own assigned trip only | Implemented: `POST /api/trips/:id/transition` with `IN_PROGRESS` |
| Complete an assigned trip | No | Yes, own assigned trip only | Implemented: `POST /api/trips/:id/transition` with `COMPLETED` |
| Cancel a trip | Yes | No | Implemented: `POST /api/trips/:id/transition` with `CANCELLED` |
| View assignment history | Yes | Own relevant history only | Planned; trip API not implemented |
| View trip activity | Yes | Own current assignments and historically assigned cancelled trips only | Implemented: `GET /api/trips/:id/activity` |

## Middleware usage

Future protected routes should compose authentication and role authorization explicitly:

```js
router.post(
    "/trips",
    authenticate,
    authorize("DISPATCHER"),
    tripController.create,
);
```

The middleware returns `401 Unauthorized` when authentication has not populated `req.user`, and `403 Forbidden` when an authenticated user lacks an allowed role.

## Driver ownership validation

Role authorization is not ownership authorization. Driver trip access must additionally:

1. Read the authenticated driver identity from `req.user.driverId`.
2. Load the target trip from PostgreSQL using a parameterized query.
3. Compare the trip's current `driver_id` with `req.user.driverId`.
4. Reject access when the IDs do not match, regardless of `driver_id`, `user_id`, or `role` values supplied by the client.
5. Use the current database assignment and status, not stale request data, for the decision.

The eligibility preview is dispatcher-only and does not assign or reserve a driver. Its transactional assignment consumer rechecks current availability and ownership inside the mutation transaction. The driver/vehicle designated-pair constraint remains a database responsibility.

## Current boundary

Login, current-profile access, reusable authorization middleware, trip creation, trip listing/filtering, individual trip retrieval, dispatcher driver-eligibility preview, atomic assignment/reassignment, lifecycle transitions, and activity retrieval are implemented. User-management, vehicle-management, and standalone assignment-history APIs remain planned and have no production endpoints yet.
