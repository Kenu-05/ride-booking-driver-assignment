const pool = require("../config/database");

const { AppError } = require("../errors/app-error");
const {
    findTripById,
    findTrips,
    insertCreatedActivity,
    insertTrip,
} = require("../repositories/trip.repository");

// These coordinates are deterministic placeholders, not geocoding results.
const SIMULATED_COORDINATES = Object.freeze({
    pickupLatitude: 6.9271,
    pickupLongitude: 79.8612,
    dropoffLatitude: 6.8500,
    dropoffLongitude: 79.8650,
});

function toSafeTrip(trip) {
    return {
        id: trip.id,
        reference: trip.reference,
        pickup: trip.pickup,
        dropoff: trip.dropoff,
        passengerCount: trip.passenger_count,
        scheduledStart: trip.scheduled_start,
        estimatedEnd: trip.estimated_end,
        pickupLatitude: trip.pickup_latitude,
        pickupLongitude: trip.pickup_longitude,
        dropoffLatitude: trip.dropoff_latitude,
        dropoffLongitude: trip.dropoff_longitude,
        driverId: trip.driver_id,
        vehicleId: trip.vehicle_id,
        driver: trip.driver_id
            ? {
                id: trip.driver_id,
                fullName: trip.driver_full_name,
            }
            : null,
        vehicle: trip.vehicle_id
            ? {
                id: trip.vehicle_id,
                registrationNumber: trip.registration_number,
                vehicleType: trip.vehicle_type,
            }
            : null,
        status: trip.status,
        version: trip.version,
        createdBy: trip.created_by,
        assignedAt: trip.assigned_at,
        startedAt: trip.started_at,
        completedAt: trip.completed_at,
        cancelledAt: trip.cancelled_at,
        createdAt: trip.created_at,
        updatedAt: trip.updated_at,
    };
}

async function listTrips(filters, user) {
    const rows = await findTrips({
        ...filters,
        restrictToDriver: user.role === "DRIVER",
        driverId: user.driverId,
    });

    return rows.map(toSafeTrip);
}

async function getTrip(id, user) {
    const trip = await findTripById({
        id,
        restrictToDriver: user.role === "DRIVER",
        driverId: user.driverId,
    });

    if (!trip) {
        throw new AppError(404, "Trip not found");
    }

    return toSafeTrip(trip);
}

async function createTrip(input, actorId) {
    const client = await pool.connect();
    let transactionStarted = false;

    try {
        await client.query("BEGIN");
        transactionStarted = true;

        const trip = await insertTrip(client, {
            ...input,
            ...SIMULATED_COORDINATES,
            createdBy: actorId,
        });

        await insertCreatedActivity(client, {
            tripId: trip.id,
            actorId,
        });

        await client.query("COMMIT");
        transactionStarted = false;

        return toSafeTrip(trip);
    } catch (error) {
        if (transactionStarted) {
            await client.query("ROLLBACK").catch((rollbackError) => {
                console.error("Failed to roll back trip creation", rollbackError);
            });
        }
        throw error;
    } finally {
        client.release();
    }
}

module.exports = { createTrip, getTrip, listTrips, toSafeTrip };
