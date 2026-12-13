const pool = require("../config/database");

const { AppError } = require("../errors/app-error");
const assignmentRepository = require("../repositories/assignment.repository");
const transitionRepository = require("../repositories/transition.repository");
const { toSafeTrip } = require("./trip.service");

const TERMINAL_STATUSES = new Set(["COMPLETED", "CANCELLED"]);

function conflict(message, details) {
    return new AppError(409, message, details);
}

function isDriverOwner(trip, user) {
    return user.role === "DRIVER" && trip.driver_id === user.driverId;
}

function validatePermission(trip, targetStatus, user) {
    if (targetStatus === "CANCELLED") {
        if (user.role !== "DISPATCHER") {
            throw new AppError(403, "Forbidden");
        }
        if (!new Set(["REQUESTED", "ASSIGNED"]).has(trip.status)) {
            throw conflict("Trip cannot be cancelled in its current state", {
                tripId: trip.id,
                currentStatus: trip.status,
                currentVersion: trip.version,
            });
        }
        return;
    }

    if (targetStatus === "IN_PROGRESS" || targetStatus === "COMPLETED") {
        if (user.role !== "DRIVER") {
            throw new AppError(403, "Forbidden");
        }
        if (!isDriverOwner(trip, user)) {
            throw new AppError(404, "Trip not found");
        }
        return;
    }

    throw conflict("Trip transition is not allowed");
}

function validateStateTransition(currentStatus, targetStatus) {
    const allowed = (currentStatus === "REQUESTED" && targetStatus === "CANCELLED")
        || (currentStatus === "ASSIGNED" && ["CANCELLED", "IN_PROGRESS"].includes(targetStatus))
        || (currentStatus === "IN_PROGRESS" && targetStatus === "COMPLETED");

    if (!allowed || TERMINAL_STATUSES.has(currentStatus)) {
        throw conflict("Trip transition is not allowed");
    }
}

function toSafeActivity(row) {
    return {
        id: row.id,
        eventType: row.event_type,
        fromStatus: row.from_status,
        toStatus: row.to_status,
        actorId: row.actor_id,
        actor: {
            id: row.actor_id,
            fullName: row.actor_full_name,
            role: row.actor_role,
        },
        createdAt: row.created_at,
        details: row.details,
    };
}

async function transitionTrip(tripId, { status, version }, user) {
    const client = await pool.connect();
    let transactionStarted = false;

    try {
        await client.query("BEGIN");
        transactionStarted = true;

        const trip = await assignmentRepository.findTripForUpdate(client, tripId);
        if (!trip) {
            throw new AppError(404, "Trip not found");
        }

        validatePermission(trip, status, user);

        if (trip.version !== version) {
            throw conflict("Trip version is stale; refresh and retry", {
                tripId,
                currentStatus: trip.status,
                currentVersion: trip.version,
            });
        }

        validateStateTransition(trip.status, status);

        const releaseAssignment = status === "CANCELLED" && trip.status === "ASSIGNED";
        const updated = await transitionRepository.updateTripTransition(client, {
            tripId,
            status,
            version,
            releaseAssignment,
        });

        if (!updated) {
            throw conflict("Trip version is stale; refresh and retry", {
                tripId,
                currentStatus: trip.status,
                currentVersion: trip.version,
            });
        }

        if (releaseAssignment) {
            await assignmentRepository.insertAssignmentHistory(client, {
                tripId,
                oldDriverId: trip.driver_id,
                newDriverId: null,
                oldVehicleId: trip.vehicle_id,
                newVehicleId: null,
                action: "RELEASED",
                actorId: user.id,
            });
        }

        await transitionRepository.insertTransitionActivity(client, {
            tripId,
            actorId: user.id,
            eventType: status === "IN_PROGRESS" ? "STARTED" : status,
            fromStatus: trip.status,
            toStatus: status,
            details: releaseAssignment
                ? {
                    oldDriverId: trip.driver_id,
                    oldVehicleId: trip.vehicle_id,
                    assignmentReleased: true,
                }
                : {},
        });

        const updatedTrip = await assignmentRepository.findTripDetails(client, tripId);

        await client.query("COMMIT");
        transactionStarted = false;

        return toSafeTrip(updatedTrip);
    } catch (error) {
        if (transactionStarted) {
            await client.query("ROLLBACK").catch((rollbackError) => {
                console.error("Failed to roll back trip transition", rollbackError);
            });
        }
        throw error;
    } finally {
        client.release();
    }
}

async function listTripActivity(tripId, user) {
    const client = await pool.connect();

    try {
        const trip = await transitionRepository.findTripForActivity(
            client,
            tripId,
            user.role === "DRIVER" ? user.driverId : null,
        );

        if (!trip) {
            throw new AppError(404, "Trip not found");
        }

        const activities = await transitionRepository.findTripActivities(client, tripId);
        return activities.map(toSafeActivity);
    } finally {
        client.release();
    }
}

module.exports = { listTripActivity, transitionTrip, toSafeActivity };
