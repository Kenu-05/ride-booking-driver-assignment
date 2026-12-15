# Dispatcher dashboard UI verification

## Automated evidence

The dispatcher dashboard tests are in `frontend/src/__tests__/dispatcher.test.jsx` and mock only the documented API modules. They verify the UI request/response wiring without changing the backend or either PostgreSQL database.

| ID | Preconditions | Action | Expected result | Status |
|---|---|---|---|---|
| FE-DISP-01 | Dispatcher context; trip list returned | Load dashboard and search by reference | Accessible trips render; summary counts reflect returned statuses; search narrows rows | Automated |
| FE-DISP-02 | Dispatcher context | Select status and service date | `GET /trips` receives `status` and `date` query parameters | Automated |
| FE-DISP-03 | Dispatcher context | Submit valid Colombo-local trip form | `POST /trips` receives offset-aware UTC instants and documented fields | Automated |
| FE-DISP-04 | Dispatcher context | Submit an end time before pickup | Client rejects the form and does not call the API | Automated |
| FE-DISP-05 | Requested trip and eligibility response | Review unavailable and eligible drivers | Ineligible cards are disabled; eligible driver can be selected; assignment includes current version | Automated |
| FE-DISP-06 | Assigned trip | Confirm cancellation | `POST /trips/:id/transition` receives `CANCELLED` and current version | Automated |
| FE-DISP-07 | Trip and activity response | Open details | Trip details and activity actor/timestamp are rendered | Automated |
| FE-DISP-08 | Authenticated driver context | Navigate to `/dispatcher` | Driver is routed to the driver dashboard; dispatcher UI is not rendered | Automated |

Run from `frontend/`:

```bash
npm.cmd test -- --run src/__tests__/dispatcher.test.jsx
```

## Manual browser checks pending

The following require a running backend, a browser session, and real seeded accounts. They were not claimed as executed in this verification:

- Login/logout and session-expiry behavior in a real browser.
- Dispatcher and driver navigation using real JWTs.
- Two browser windows submitting conflicting assignments and observing one success/one conflict.
- Refreshing eligibility after a `409` stale or schedule conflict.
- Responsive mobile drawer, modal focus/escape behavior, and keyboard navigation.
- Real persistence confirmation after create, assign, reassign, cancel, and lifecycle transitions.
