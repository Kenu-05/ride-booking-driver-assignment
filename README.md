# RideDispatch

RideDispatch is a role-based ride booking and driver assignment system with conflict-free scheduling, transactional assignments, secure trip management, and audit history.

## Repository layout

- `backend/` — Express/CommonJS API, PostgreSQL repositories, services, validators, seed/reset scripts, and integration tests.
- `frontend/` — React/Vite dispatcher and driver dashboards.
- `database/migrations/` — PostgreSQL schema and exclusion constraints.
- `docs/` — API, architecture, permissions, test evidence, verification, and demo guidance.

## Requirements

- Node.js compatible with the installed project dependencies.
- PostgreSQL 15 or compatible PostgreSQL with `btree_gist` available.
- Two local databases are recommended: `ride_dispatch` for demonstration and `ride_dispatch_test` for tests.

## Local setup

1. Copy `backend/.env.example` to a private `backend/.env` and set `DATABASE_URL`, `TEST_DATABASE_URL`, `JWT_SECRET`, and `CLIENT_URL`.
2. Copy `frontend/.env.example` to a private `frontend/.env` and set `VITE_API_URL` to the backend API base URL.
3. Apply `database/migrations/001_initial_schema.sql` to the intended local database.
4. Run `npm install` in both `backend/` and `frontend/`.
5. Seed only the database intended for demonstration with `npm run db:seed` from `backend/`.

Never place real credentials, JWTs, or production connection strings in source control. Integration tests require `TEST_DATABASE_URL` and verify that it points to the isolated local `ride_dispatch_test` database.

## Run locally

```bash
cd backend
npm run dev

# in another terminal
cd frontend
npm run dev
```

The API exposes `/api/health` and `/api/health/db`. The frontend uses `VITE_API_URL` and defaults to the local Vite URL documented in the environment example.

## Verification

```bash
cd backend
npm test
npm run test:db

cd ../frontend
npm test
npm run lint
npm run build
```

The complete evidence and limitations are in [docs/final-verification.md](docs/final-verification.md). Use [docs/demo-recording-guide.md](docs/demo-recording-guide.md) for a manual demonstration sequence.

## Security and workflow notes

- JWT authentication reloads the current user and enforces expiry/signature checks.
- Dispatcher and driver permissions are enforced server-side.
- Assignment and lifecycle mutations use transactions, row/resource locking, version checks, and audit activity.
- Driver and vehicle overlap constraints cover only `ASSIGNED` and `IN_PROGRESS` trips and use half-open intervals `[start, end)`.
- Cancelled assigned trips retain historical assignment IDs for read-only driver history while immediately releasing scheduling reservations.
