async function updateTripTransition(client, {
    tripId,
    status,
    version,
    releaseAssignment,
}) {
    const result = await client.query(
        `UPDATE trips
         SET driver_id = CASE WHEN $4::boolean THEN NULL ELSE driver_id END,
             vehicle_id = CASE WHEN $4::boolean THEN NULL ELSE vehicle_id END,
             status = $1,
             started_at = CASE WHEN $1 = 'IN_PROGRESS' THEN now() ELSE started_at END,
             completed_at = CASE WHEN $1 = 'COMPLETED' THEN now() ELSE completed_at END,
             cancelled_at = CASE WHEN $1 = 'CANCELLED' THEN now() ELSE cancelled_at END,
             version = version + 1,
             updated_at = now()
         WHERE id = $2
           AND version = $3
         RETURNING id, status, version`,
        [status, tripId, version, releaseAssignment],
    );

    return result.rows[0] || null;
}

async function insertTransitionActivity(client, {
    tripId,
    actorId,
    eventType,
    fromStatus,
    toStatus,
    details = {},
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
        [tripId, actorId, eventType, fromStatus, toStatus, JSON.stringify(details)],
    );
}

async function findTripForActivity(client, tripId, driverId = null) {
    const result = await client.query(
        `SELECT t.id
         FROM trips AS t
         WHERE t.id = $1
           AND ($2::integer IS NULL OR t.driver_id = $2::integer)`,
        [tripId, driverId],
    );

    return result.rows[0] || null;
}

async function findTripActivities(client, tripId) {
    const result = await client.query(
        `SELECT
            a.id,
            a.event_type,
            a.from_status,
            a.to_status,
            a.actor_id,
            u.full_name AS actor_full_name,
            u.role AS actor_role,
            a.created_at,
            a.details
         FROM trip_activity AS a
         JOIN users AS u ON u.id = a.actor_id
         WHERE a.trip_id = $1
         ORDER BY a.created_at ASC, a.id ASC`,
        [tripId],
    );

    return result.rows;
}

module.exports = {
    findTripActivities,
    findTripForActivity,
    insertTransitionActivity,
    updateTripTransition,
};
