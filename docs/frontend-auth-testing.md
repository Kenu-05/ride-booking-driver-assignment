# RideDispatch frontend authentication testing

## Automated verification

Run from `frontend`:

```bash
npm install
npm test
npm run lint
npm run build
```

The suite mocks only the authentication API module; production code always calls the configured backend.

| Test ID | Preconditions | Action | Expected result | Actual result | Status |
|---|---|---|---|---|---|
| FE-AUTH-01 | Login page; empty form | Submit | Required-field alert; no request | Required-field alert rendered | PASS |
| FE-AUTH-02 | Mock dispatcher login | Submit valid dispatcher credentials | Token is stored and `/dispatcher` opens | Dispatcher placeholder rendered; token stored | PASS |
| FE-AUTH-03 | Mock driver login and `/auth/me` | Submit valid driver credentials | Token is stored and `/driver` opens | Driver placeholder rendered | PASS |
| FE-AUTH-04 | Login page; password entered | Toggle visibility | Password changes between hidden and text input | Toggle behavior passed | PASS |
| FE-AUTH-05 | Mock `401` login response | Submit invalid credentials | Safe invalid-credentials message | Correct alert rendered | PASS |
| FE-AUTH-06 | No session | Open `/dispatcher` | Redirect to `/login`; protected content is not shown | Login page rendered | PASS |
| FE-AUTH-07 | Stored token and mocked `/auth/me` | Reload/auth initialization | Current backend user is restored before protected content | Provider restoration path implemented; automated mock coverage included in FE-AUTH-03 | PASS |
| FE-AUTH-08 | Authenticated user | Click sign out | Session storage is cleared and protected state is removed | Implemented in shared dashboard layout; manual browser check pending | PENDING |
| FE-AUTH-09 | Authenticated user with opposite role | Open incompatible dashboard URL | Redirect to the authorized role dashboard | Route guard implemented; manual browser check pending | PENDING |
| FE-AUTH-10 | Backend unavailable during restoration | Restore token with network failure | Recoverable session error; valid session is not cleared as invalid | Provider behavior implemented; manual browser check pending | PENDING |

Current automated result: **Vitest 5 passed, 0 failed**. ESLint and Vite production build also passed. No real-browser flow was claimed in this module.

## Manual browser verification

1. Start the backend with its configured environment and run `npm run dev` in `frontend`.
2. Open the Vite URL and verify the split desktop login layout, local typography, visible focus states, password toggle, and responsive mobile layout.
3. Log in with a seeded dispatcher and driver account; verify `/dispatcher` and `/driver` respectively.
4. While authenticated, visit the opposite dashboard URL and verify role-based redirect.
5. Refresh the page and verify `/auth/me` restoration; use Sign out and verify redirect to `/login`.
6. Stop the backend during restoration and verify the recoverable error state rather than a false invalid-credentials message.

## Security note

This assessment prototype stores only the JWT and safe user profile in `sessionStorage`; passwords are never stored. Browser-accessible token storage can be exposed by an XSS vulnerability. A production deployment should consider secure, appropriately scoped `HttpOnly` cookies with CSRF protection and a stronger session architecture.

## Configuration

Copy [frontend/.env.example](../frontend/.env.example) to a private `.env` file and set `VITE_API_URL` to the backend API base URL. Do not place backend secrets in Vite variables because `VITE_*` values are browser-visible.
