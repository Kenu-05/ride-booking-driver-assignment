const pool = require("../config/database");

async function findTripForExclusion(client, tripId) {
    const result = await client.query(
        `SELECT id, passenger_count, scheduled_start, estimated_end, status
         FROM trips
         WHERE id = $1`,
        [tripId],
    );

    return result.rows[0] || null;
}

async function findDriverForAssignment(client, driverId) {
    const result = await client.query(
        `SELECT id, vehicle_id
         FROM drivers
         WHERE id = $1`,
        [driverId],
    );

    return result.rows[0] || null;
}

async function findDriverAvailability({
    client = pool,
    start,
    end,
    passengers,
    excludeTripId = null,
}) {
    const result = await client.query(
        `SELECT
            d.id AS driver_id,
            u.full_name AS driver_full_name,
            d.is_available AS driver_is_available,
            v.id AS vehicle_id,
            v.registration_number,
            v.vehicle_type,
            v.capacity,
            v.is_available AS vehicle_is_available,
            COALESCE(driver_conflicts.conflicts, '[]'::jsonb) AS driver_conflicts,
            COALESCE(vehicle_conflicts.conflicts, '[]'::jsonb) AS vehicle_conflicts
         FROM drivers AS d
         JOIN users AS u ON u.id = d.user_id AND u.role = 'DRIVER'
         JOIN vehicles AS v ON v.id = d.vehicle_id
         LEFT JOIN LATERAL (
             SELECT jsonb_agg(
                 jsonb_build_object(
                     'id', t.id,
                     'reference', t.reference,
                     'scheduledStart', t.scheduled_start,
                     'estimatedEnd', t.estimated_end
                 ) ORDER BY t.scheduled_start, t.id
             ) AS conflicts
             FROM trips AS t
             WHERE t.driver_id = d.id
               AND t.status IN ('ASSIGNED', 'IN_PROGRESS')
               AND t.scheduled_start < $2::timestamptz
               AND t.estimated_end > $1::timestamptz
               AND ($3::integer IS NULL OR t.id <> $3::integer)
         ) AS driver_conflicts ON true
         LEFT JOIN LATERAL (
             SELECT jsonb_agg(
                 jsonb_build_object(
                     'id', t.id,
                     'reference', t.reference,
                     'scheduledStart', t.scheduled_start,
                     'estimatedEnd', t.estimated_end
                 ) ORDER BY t.scheduled_start, t.id
             ) AS conflicts
             FROM trips AS t
             WHERE t.vehicle_id = v.id
               AND t.status IN ('ASSIGNED', 'IN_PROGRESS')
               AND t.scheduled_start < $2::timestamptz
               AND t.estimated_end > $1::timestamptz
               AND ($3::integer IS NULL OR t.id <> $3::integer)
         ) AS vehicle_conflicts ON true
         ORDER BY d.id`,
        [start, end, excludeTripId],
    );

    return result.rows;
}

module.exports = { findDriverAvailability, findDriverForAssignment, findTripForExclusion };
