const pool = require("../config/database");

const { AppError } = require("../errors/app-error");
const assignmentRepository = require("../repositories/assignment.repository");
const driverRepository = require("../repositories/driver.repository");
const { getDriverEligibility } = require("./driver.service");
const { toSafeTrip } = require("./trip.service");

const ASSIGNABLE_STATUSES = new Set(["REQUESTED", "ASSIGNED"]);

function conflictError(message) {
    return new AppError(409, message);
}

async function assignTrip(tripId, { driverId, version }, actorId) {
    const client = await pool.connect();
    let transactionStarted = false;

    try {
        await client.query("BEGIN");
        transactionStarted = true;

        const trip = await assignmentRepository.findTripForUpdate(client, tripId);

        if (!trip) {
            throw new AppError(404, "Trip not found");
        }
        if (!ASSIGNABLE_STATUSES.has(trip.status)) {
            throw new AppError(409, "Trip cannot be assigned in its current state", {
                tripId,
                currentStatus: trip.status,
                currentVersion: trip.version,
            });
        }
        if (trip.version !== version) {
            throw new AppError(409, "Trip version is stale; refresh and retry", {
                tripId,
                currentStatus: trip.status,
                currentVersion: trip.version,
            });
        }
        if (trip.status === "ASSIGNED" && trip.driver_id === driverId) {
            throw conflictError("Trip is already assigned to this driver");
        }

        const targetDriver = await driverRepository.findDriverForAssignment(client, driverId);
        if (!targetDriver) {
            throw new AppError(404, "Driver not found");
        }

        const resourceLocks = await assignmentRepository.lockAssignmentResources(
            client,
            [trip.driver_id, targetDriver.id],
            [trip.vehicle_id, targetDriver.vehicle_id],
        );
        const lockedDriver = resourceLocks.drivers.find((driver) => driver.id === driverId);

        if (!lockedDriver) {
            throw new AppError(404, "Driver not found");
        }

        const eligibility = await getDriverEligibility({
            start: trip.scheduled_start.toISOString(),
            end: trip.estimated_end.toISOString(),
            passengers: trip.passenger_count,
            ...(trip.status === "ASSIGNED" ? { excludeTripId: trip.id } : {}),
        }, client);
        const selected = eligibility.find((driver) => driver.driverId === driverId);

        if (!selected || !selected.eligible) {
            throw new AppError(
                409,
                selected
                    ? "Selected driver is not eligible for this trip"
                    : "Driver is not eligible for this trip",
                {
                    driverId,
                    reasons: selected ? selected.ineligibilityReasons : [],
                },
            );
        }

        const updatedTrip = await assignmentRepository.updateTripAssignment(client, {
            tripId,
            driverId,
            vehicleId: lockedDriver.vehicle_id,
            version,
        });

        if (!updatedTrip) {
            throw conflictError("Trip version is stale; refresh and retry");
        }

        const action = trip.status === "REQUESTED" ? "ASSIGNED" : "REASSIGNED";
        const eventType = action;
        await assignmentRepository.insertAssignmentHistory(client, {
            tripId,
            oldDriverId: trip.driver_id,
            newDriverId: driverId,
            oldVehicleId: trip.vehicle_id,
            newVehicleId: lockedDriver.vehicle_id,
            action,
            actorId,
        });
        await assignmentRepository.insertAssignmentActivity(client, {
            tripId,
            actorId,
            eventType,
            fromStatus: trip.status,
            toStatus: "ASSIGNED",
            oldDriverId: trip.driver_id,
            newDriverId: driverId,
            oldVehicleId: trip.vehicle_id,
            newVehicleId: lockedDriver.vehicle_id,
        });

        const assignedTrip = await assignmentRepository.findTripDetails(client, tripId);

        await client.query("COMMIT");
        transactionStarted = false;

        return toSafeTrip(assignedTrip);
    } catch (error) {
        if (transactionStarted) {
            await client.query("ROLLBACK").catch((rollbackError) => {
                console.error("Failed to roll back trip assignment", rollbackError);
            });
        }

        if (error && error.code === "23P01") {
            throw conflictError("Driver or vehicle schedule conflicts with another active trip");
        }
        throw error;
    } finally {
        client.release();
    }
}

module.exports = { assignTrip };
