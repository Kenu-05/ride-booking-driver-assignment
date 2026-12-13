# RideDispatch Entity Relationship Diagram

```mermaid
erDiagram
    USERS {
        integer id PK "identity"
        text full_name
        text username UK
        text password_hash
        text role "DISPATCHER or DRIVER"
        timestamptz created_at
        timestamptz updated_at
    }

    VEHICLES {
        integer id PK "identity"
        text registration_number UK
        text vehicle_type
        integer capacity "positive"
        boolean is_available
        timestamptz created_at
        timestamptz updated_at
    }

    DRIVERS {
        integer id PK "identity"
        integer user_id FK_UK
        integer vehicle_id FK_UK
        boolean is_available
        timestamptz created_at
        timestamptz updated_at
    }

    TRIPS {
        integer id PK "identity"
        text reference UK "generated stored"
        text pickup
        text dropoff
        integer passenger_count "positive"
        timestamptz scheduled_start
        timestamptz estimated_end
        numeric pickup_latitude
        numeric pickup_longitude
        numeric dropoff_latitude
        numeric dropoff_longitude
        integer driver_id FK "nullable"
        integer vehicle_id FK "nullable"
        text status
        integer version "positive"
        integer created_by FK
        timestamptz assigned_at
        timestamptz started_at
        timestamptz completed_at
        timestamptz cancelled_at
        timestamptz created_at
        timestamptz updated_at
    }

    ASSIGNMENT_HISTORY {
        integer id PK "identity"
        integer trip_id FK
        integer old_driver_id FK
        integer new_driver_id FK
        integer old_vehicle_id FK
        integer new_vehicle_id FK
        text action
        integer actor_id FK
        timestamptz created_at
    }

    TRIP_ACTIVITY {
        integer id PK "identity"
        integer trip_id FK
        integer actor_id FK
        text event_type
        text from_status
        text to_status
        jsonb details
        timestamptz created_at
    }

    USERS ||--o| DRIVERS : "user_id UNIQUE"
    VEHICLES ||--o| DRIVERS : "vehicle_id UNIQUE"
    USERS ||--o{ TRIPS : "created_by"
    DRIVERS ||--o{ TRIPS : "(driver_id, vehicle_id) designated pair"
    TRIPS ||--o{ ASSIGNMENT_HISTORY : "trip_id"
    USERS ||--o{ ASSIGNMENT_HISTORY : "actor_id"
    DRIVERS ||--o{ ASSIGNMENT_HISTORY : "old/new driver"
    VEHICLES ||--o{ ASSIGNMENT_HISTORY : "old/new vehicle"
    TRIPS ||--o{ TRIP_ACTIVITY : "trip_id"
    USERS ||--o{ TRIP_ACTIVITY : "actor_id"
```

## Constraint notes

- `DRIVERS.user_id` and `DRIVERS.vehicle_id` are each unique, implementing the fixed one-driver-to-one-vehicle assignment model.
- `TRIPS` uses a composite foreign key: `(driver_id, vehicle_id)` references `DRIVERS(id, vehicle_id)`. The pair must be the driver’s designated vehicle.
- `TRIPS.reference` is generated from the identity `id` and is unique.
- Active-trip scheduling is protected by PostgreSQL GiST exclusion constraints using `btree_gist` and half-open `[scheduled_start, estimated_end)` ranges.
- `ASSIGNMENT_HISTORY` has separate foreign keys for old/new drivers and vehicles; the migration does not impose a composite-pair constraint on historical snapshots.
