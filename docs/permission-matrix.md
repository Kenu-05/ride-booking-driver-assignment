# RideDispatch Permission Matrix

Authorization is applied after JWT authentication. The authentication middleware populates trusted `req.user` data from the verified token and the current PostgreSQL user record. The authorization middleware checks only `req.user.role`; it never trusts role or user IDs from request bodies or query parameters.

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
| Assign or reassign drivers and vehicles | Yes | No | Planned; assignment API not implemented |
| Start an assigned trip | No | Yes, own assigned trip only | Planned; trip API not implemented |
| Complete an assigned trip | No | Yes, own assigned trip only | Planned; trip API not implemented |
| Cancel a trip | Yes | Policy to be defined | Planned; trip API not implemented |
| View assignment history | Yes | Own relevant history only | Planned; trip API not implemented |
| View trip activity | Yes | Own relevant trips only | Planned; trip API not implemented |

## Middleware usage

Future routes should compose authentication and role authorization explicitly:

```js
router.post(
    "/trips",
    authenticate,
    authorize("DISPATCHER"),
    tripController.create,
);
```

Multiple roles can be allowed when a route is shared:

```js
router.get(
    "/profile-or-dashboard-data",
    authenticate,
    authorize("DISPATCHER", "DRIVER"),
    controller.handle,
);
```

The middleware returns:

- **401 Unauthorized** when authentication has not populated `req.user`.
- **403 Forbidden** when an authenticated user lacks an allowed role.

## Driver ownership validation

Role authorization is not ownership authorization. A future driver trip endpoint must additionally:

1. Read the authenticated driver identity from `req.user.driverId`.
2. Load the target trip from PostgreSQL using a parameterized query.
3. Compare the trip’s current `driver_id` with `req.user.driverId`.
4. Reject access when the IDs do not match, regardless of `driver_id`, `user_id`, or `role` values supplied by the client.
5. Use the current database assignment and status, not stale request data, for the decision.

Dispatcher access should be enforced separately by the route’s role policy. The driver/vehicle designated-pair constraint remains a database responsibility and must not be replaced by request-body checks.

## Current boundary

Login, current-profile access, reusable authorization middleware, trip creation, trip listing/filtering, and individual trip retrieval are implemented. Assignment/reassignment, cancellation, start, completion, user-management, vehicle-management, and audit-view APIs remain planned and have no production endpoints yet.
