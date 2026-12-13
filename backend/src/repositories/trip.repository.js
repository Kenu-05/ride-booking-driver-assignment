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

module.exports = { insertCreatedActivity, insertTrip };
