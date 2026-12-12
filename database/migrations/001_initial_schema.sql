BEGIN;

-- Required by the GiST exclusion constraints used for booking intervals.
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- The model intentionally assumes one driver is permanently designated to
-- one vehicle at a time. A driver and vehicle therefore form one assignable
-- pair in drivers, enforced by the composite foreign key on trips.

CREATE TABLE users (
    id           integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    full_name    text        NOT NULL,
    username     text        NOT NULL UNIQUE,
    password_hash text       NOT NULL,
    role         text        NOT NULL CHECK (role IN ('DISPATCHER', 'DRIVER')),
    created_at   timestamptz NOT NULL DEFAULT now(),
    updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE vehicles (
    id                  integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    registration_number text        NOT NULL UNIQUE,
    vehicle_type        text        NOT NULL,
    capacity            integer     NOT NULL CHECK (capacity > 0),
    is_available        boolean     NOT NULL DEFAULT true,
    created_at          timestamptz NOT NULL DEFAULT now(),
    updated_at          timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE drivers (
    id           integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id      integer     NOT NULL UNIQUE REFERENCES users (id),
    vehicle_id   integer     NOT NULL UNIQUE REFERENCES vehicles (id),
    is_available boolean     NOT NULL DEFAULT true,
    created_at   timestamptz NOT NULL DEFAULT now(),
    updated_at   timestamptz NOT NULL DEFAULT now(),
    UNIQUE (id, vehicle_id)
);

CREATE TABLE trips (
    id                integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    reference         text GENERATED ALWAYS AS ('TRIP-' || lpad(id::text, 8, '0')) STORED UNIQUE,
    pickup            text        NOT NULL,
    dropoff           text        NOT NULL,
    passenger_count   integer     NOT NULL CHECK (passenger_count > 0),
    scheduled_start   timestamptz NOT NULL,
    estimated_end     timestamptz NOT NULL,
    pickup_latitude   numeric(9, 6) NOT NULL CHECK (pickup_latitude BETWEEN -90 AND 90),
    pickup_longitude  numeric(9, 6) NOT NULL CHECK (pickup_longitude BETWEEN -180 AND 180),
    dropoff_latitude  numeric(9, 6) NOT NULL CHECK (dropoff_latitude BETWEEN -90 AND 90),
    dropoff_longitude numeric(9, 6) NOT NULL CHECK (dropoff_longitude BETWEEN -180 AND 180),
    driver_id         integer,
    vehicle_id        integer,
    status            text        NOT NULL DEFAULT 'REQUESTED'
                                  CHECK (status IN ('REQUESTED', 'ASSIGNED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED')),
    version           integer     NOT NULL DEFAULT 1 CHECK (version > 0),
    created_by        integer     NOT NULL REFERENCES users (id),
    assigned_at       timestamptz,
    started_at        timestamptz,
    completed_at      timestamptz,
    cancelled_at      timestamptz,
    created_at        timestamptz NOT NULL DEFAULT now(),
    updated_at        timestamptz NOT NULL DEFAULT now(),
    CHECK (estimated_end > scheduled_start),
    CHECK ((driver_id IS NULL) = (vehicle_id IS NULL)),
    CHECK (status <> 'REQUESTED' OR (driver_id IS NULL AND vehicle_id IS NULL)),
    CHECK (status IN ('REQUESTED', 'CANCELLED') OR (driver_id IS NOT NULL AND vehicle_id IS NOT NULL)),
    FOREIGN KEY (driver_id, vehicle_id) REFERENCES drivers (id, vehicle_id)
);

CREATE TABLE assignment_history (
    id             integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    trip_id        integer     NOT NULL REFERENCES trips (id) ON DELETE CASCADE,
    old_driver_id  integer     REFERENCES drivers (id),
    new_driver_id  integer     REFERENCES drivers (id),
    old_vehicle_id integer     REFERENCES vehicles (id),
    new_vehicle_id integer     REFERENCES vehicles (id),
    action         text        NOT NULL,
    actor_id       integer     NOT NULL REFERENCES users (id),
    created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE trip_activity (
    id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    trip_id     integer     NOT NULL REFERENCES trips (id) ON DELETE CASCADE,
    actor_id    integer     NOT NULL REFERENCES users (id),
    event_type  text        NOT NULL,
    from_status text,
    to_status   text,
    details     jsonb       NOT NULL DEFAULT '{}'::jsonb,
    created_at  timestamptz NOT NULL DEFAULT now(),
    CHECK (from_status IS NULL OR from_status IN ('REQUESTED', 'ASSIGNED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED')),
    CHECK (to_status IS NULL OR to_status IN ('REQUESTED', 'ASSIGNED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'))
);

-- Half-open [scheduled_start, estimated_end) intervals permit back-to-back trips.
-- Only trips that reserve resources participate in these constraints.
ALTER TABLE trips
    ADD CONSTRAINT trips_no_overlapping_driver_bookings
    EXCLUDE USING gist (
        driver_id WITH =,
        tstzrange(scheduled_start, estimated_end, '[)') WITH &&
    ) WHERE (status IN ('ASSIGNED', 'IN_PROGRESS') AND driver_id IS NOT NULL);

ALTER TABLE trips
    ADD CONSTRAINT trips_no_overlapping_vehicle_bookings
    EXCLUDE USING gist (
        vehicle_id WITH =,
        tstzrange(scheduled_start, estimated_end, '[)') WITH &&
    ) WHERE (status IN ('ASSIGNED', 'IN_PROGRESS') AND vehicle_id IS NOT NULL);

CREATE INDEX trips_status_scheduled_start_idx ON trips (status, scheduled_start);
CREATE INDEX trips_driver_scheduled_start_idx ON trips (driver_id, scheduled_start)
    WHERE driver_id IS NOT NULL;
CREATE INDEX trips_vehicle_scheduled_start_idx ON trips (vehicle_id, scheduled_start)
    WHERE vehicle_id IS NOT NULL;
CREATE INDEX trips_created_by_created_at_idx ON trips (created_by, created_at DESC);
CREATE INDEX assignment_history_trip_created_at_idx ON assignment_history (trip_id, created_at DESC);
CREATE INDEX assignment_history_actor_created_at_idx ON assignment_history (actor_id, created_at DESC);
CREATE INDEX trip_activity_trip_created_at_idx ON trip_activity (trip_id, created_at DESC);
CREATE INDEX trip_activity_event_type_created_at_idx ON trip_activity (event_type, created_at DESC);

COMMIT;
