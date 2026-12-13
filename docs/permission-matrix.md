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
| View assigned trips | No | Yes, own current assignments only | Implemented: `GET /api/trips` |
| View a trip by ID | Yes, any existing trip | Yes, own current assignments only | Implemented: `GET /api/trips/:id` |
| Preview driver eligibility | Yes | No | Implemented: `GET /api/drivers?start=&end=&passengers=`; read-only |
| Assign or reassign drivers and vehicles | Yes | No | Implemented: `POST /api/trips/:id/assign` |
| Start an assigned trip | No | Yes, own assigned trip only | Planned; trip API not implemented |
| Complete an assigned trip | No | Yes, own assigned trip only | Planned; trip API not implemented |
| Cancel a trip | Yes | Policy to be defined | Planned; trip API not implemented |
| View assignment history | Yes | Own relevant history only | Planned; trip API not implemented |
| View trip activity | Yes | Own relevant trips only | Planned; trip API not implemented |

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

The eligibility preview is dispatcher-only and does not assign or reserve a driver. Its future transactional assignment consumer must recheck current availability and ownership inside the mutation transaction. The driver/vehicle designated-pair constraint remains a database responsibility.

## Current boundary

Login, current-profile access, reusable authorization middleware, trip creation, trip listing/filtering, individual trip retrieval, dispatcher driver-eligibility preview, and atomic assignment/reassignment are implemented. Cancellation, start, completion, user-management, vehicle-management, and audit-view APIs remain planned and have no production endpoints yet.
