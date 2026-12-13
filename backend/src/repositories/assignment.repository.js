async function findTripForUpdate(client, tripId) {
    const result = await client.query(
        `SELECT
            id,
            scheduled_start,
            estimated_end,
            passenger_count,
            driver_id,
            vehicle_id,
            status,
            version
         FROM trips
         WHERE id = $1
         FOR UPDATE`,
        [tripId],
    );

    return result.rows[0] || null;
}

async function lockAssignmentResources(client, driverIds, vehicleIds) {
    const sortedDriverIds = [...new Set(driverIds.filter(Number.isInteger))].sort((a, b) => a - b);
    const sortedVehicleIds = [...new Set(vehicleIds.filter(Number.isInteger))].sort((a, b) => a - b);

    const drivers = sortedDriverIds.length === 0
        ? []
        : (await client.query(
            `SELECT id, vehicle_id
             FROM drivers
             WHERE id = ANY($1::integer[])
             ORDER BY id
             FOR UPDATE`,
            [sortedDriverIds],
        )).rows;

    const vehicles = sortedVehicleIds.length === 0
        ? []
        : (await client.query(
            `SELECT id
             FROM vehicles
             WHERE id = ANY($1::integer[])
             ORDER BY id
             FOR UPDATE`,
            [sortedVehicleIds],
        )).rows;

    return { drivers, vehicles };
}

async function updateTripAssignment(client, { tripId, driverId, vehicleId, version }) {
    const result = await client.query(
        `UPDATE trips
         SET driver_id = $1,
             vehicle_id = $2,
             status = 'ASSIGNED',
             version = version + 1,
             assigned_at = now(),
             updated_at = now()
         WHERE id = $3
           AND version = $4
         RETURNING id, driver_id, vehicle_id, status, version`,
        [driverId, vehicleId, tripId, version],
    );

    return result.rows[0] || null;
}

async function findTripDetails(client, tripId) {
    const result = await client.query(
        `SELECT
            t.id,
            t.reference,
            t.pickup,
            t.dropoff,
            t.passenger_count,
            t.scheduled_start,
            t.estimated_end,
            t.pickup_latitude,
            t.pickup_longitude,
            t.dropoff_latitude,
            t.dropoff_longitude,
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
            t.updated_at
         FROM trips AS t
         LEFT JOIN drivers AS d ON d.id = t.driver_id
         LEFT JOIN users AS du ON du.id = d.user_id
         LEFT JOIN vehicles AS v ON v.id = t.vehicle_id
         WHERE t.id = $1`,
        [tripId],
    );

    return result.rows[0] || null;
}

async function insertAssignmentHistory(client, {
    tripId,
    oldDriverId,
    newDriverId,
    oldVehicleId,
    newVehicleId,
    action,
    actorId,
}) {
    await client.query(
        `INSERT INTO assignment_history (
            trip_id,
            old_driver_id,
            new_driver_id,
            old_vehicle_id,
            new_vehicle_id,
            action,
            actor_id
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [tripId, oldDriverId, newDriverId, oldVehicleId, newVehicleId, action, actorId],
    );
}

async function insertAssignmentActivity(client, {
    tripId,
    actorId,
    eventType,
    fromStatus,
    toStatus,
    oldDriverId,
    newDriverId,
    oldVehicleId,
    newVehicleId,
}) {
    await client.query(
        `INSERT INTO trip_activity (
            trip_id,
            actor_id,
            event_type,
            from_status,
            to_status,
            details
         )
         VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
        [
            tripId,
            actorId,
            eventType,
            fromStatus,
            toStatus,
            JSON.stringify({
                oldDriverId,
                newDriverId,
                oldVehicleId,
                newVehicleId,
            }),
        ],
    );
}

module.exports = {
    findTripForUpdate,
    findTripDetails,
    insertAssignmentActivity,
    insertAssignmentHistory,
    lockAssignmentResources,
    updateTripAssignment,
};
