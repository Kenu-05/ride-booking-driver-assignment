const pool = require("../config/database");

const TRIP_SELECT = `SELECT
    t.id,
    t.reference,
    t.pickup,
    t.dropoff,
    t.passenger_count,
    t.scheduled_start,
    t.estimated_end,
    t.driver_id,
    du.full_name AS driver_full_name,
    t.vehicle_id,
    v.registration_number,
    v.vehicle_type,
    t.status,
    t.version,
    t.created_by,
    t.assigned_at,
    t.started_at,
    t.completed_at,
    t.cancelled_at,
    t.created_at,
    t.updated_at`;

const TRIP_JOINS = `FROM trips AS t
    LEFT JOIN drivers AS d ON d.id = t.driver_id
    LEFT JOIN users AS du ON du.id = d.user_id
    LEFT JOIN vehicles AS v ON v.id = t.vehicle_id`;

async function insertTrip(client, trip) {
    const result = await client.query(
        `INSERT INTO trips (
            pickup,
            dropoff,
            passenger_count,
            scheduled_start,
            estimated_end,
            pickup_latitude,
            pickup_longitude,
            dropoff_latitude,
            dropoff_longitude,
            driver_id,
            vehicle_id,
            status,
            version,
            created_by
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NULL, NULL, 'REQUESTED', 1, $10)
        RETURNING
            id,
            reference,
            pickup,
            dropoff,
            passenger_count,
            scheduled_start,
            estimated_end,
            pickup_latitude,
            pickup_longitude,
            dropoff_latitude,
            dropoff_longitude,
            driver_id,
            vehicle_id,
            status,
            version,
            created_by,
            assigned_at,
            started_at,
            completed_at,
            cancelled_at,
            created_at,
            updated_at`,
        [
            trip.pickup,
            trip.dropoff,
            trip.passengerCount,
            trip.scheduledStart,
            trip.estimatedEnd,
            trip.pickupLatitude,
            trip.pickupLongitude,
            trip.dropoffLatitude,
            trip.dropoffLongitude,
            trip.createdBy,
        ],
    );

    return result.rows[0];
}

async function insertCreatedActivity(client, { tripId, actorId }) {
    await client.query(
        `INSERT INTO trip_activity (
            trip_id,
            actor_id,
            event_type,
            from_status,
            to_status,
            details
        )
        VALUES ($1, $2, 'CREATED', NULL, 'REQUESTED', $3::jsonb)`,
        [
            tripId,
            actorId,
            JSON.stringify({ simulatedCoordinates: true }),
        ],
    );
}

async function findTrips({ status = null, date = null, restrictToDriver, driverId = null }) {
    const result = await pool.query(
        `${TRIP_SELECT}
         ${TRIP_JOINS}
         WHERE ($1::text IS NULL OR t.status = $1)
           AND (
               $2::date IS NULL
               OR (
                   t.scheduled_start >= ($2::date AT TIME ZONE 'Asia/Colombo')
                   AND t.scheduled_start < (($2::date + 1) AT TIME ZONE 'Asia/Colombo')
               )
           )
           AND ($3::boolean = false OR t.driver_id = $4::integer)
         ORDER BY t.scheduled_start ASC, t.id ASC`,
        [status, date, restrictToDriver, driverId],
    );

    return result.rows;
}

async function findTripById({ id, restrictToDriver, driverId = null }) {
    const result = await pool.query(
        `${TRIP_SELECT}
         ${TRIP_JOINS}
         WHERE t.id = $1
           AND ($2::boolean = false OR t.driver_id = $3::integer)`,
        [id, restrictToDriver, driverId],
    );

    return result.rows[0] || null;
}

module.exports = { findTripById, findTrips, insertCreatedActivity, insertTrip };
