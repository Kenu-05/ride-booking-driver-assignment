const pool = require("../config/database");

const { AppError } = require("../errors/app-error");
const driverRepository = require("../repositories/driver.repository");

const REASONS = Object.freeze({
    DRIVER_UNAVAILABLE: "Driver is operationally unavailable",
    VEHICLE_UNAVAILABLE: "Designated vehicle is operationally unavailable",
    INSUFFICIENT_CAPACITY: "Designated vehicle capacity is insufficient",
    DRIVER_BOOKED: "Driver has an overlapping active trip",
    VEHICLE_BOOKED: "Designated vehicle has an overlapping active trip",
});

function sameInstant(left, right) {
    return new Date(left).getTime() === new Date(right).getTime();
}

function exclusionIsValid(trip, query) {
    return trip
        && trip.status === "ASSIGNED"
        && trip.passenger_count === query.passengers
        && sameInstant(trip.scheduled_start, query.start)
        && sameInstant(trip.estimated_end, query.end);
}

function conflictReason(code, conflicts) {
    return {
        code,
        message: REASONS[code],
        conflictingTrips: conflicts,
    };
}

function toEligibility(row, passengers) {
    const reasons = [];

    if (!row.driver_is_available) {
        reasons.push({
            code: "DRIVER_UNAVAILABLE",
            message: REASONS.DRIVER_UNAVAILABLE,
        });
    }
    if (!row.vehicle_is_available) {
        reasons.push({
            code: "VEHICLE_UNAVAILABLE",
            message: REASONS.VEHICLE_UNAVAILABLE,
        });
    }
    if (row.capacity < passengers) {
        reasons.push({
            code: "INSUFFICIENT_CAPACITY",
            message: REASONS.INSUFFICIENT_CAPACITY,
        });
    }
    if (row.driver_conflicts.length > 0) {
        reasons.push(conflictReason("DRIVER_BOOKED", row.driver_conflicts));
    }
    if (row.vehicle_conflicts.length > 0) {
        reasons.push(conflictReason("VEHICLE_BOOKED", row.vehicle_conflicts));
    }

    return {
        driverId: row.driver_id,
        fullName: row.driver_full_name,
        vehicle: {
            id: row.vehicle_id,
            registrationNumber: row.registration_number,
            vehicleType: row.vehicle_type,
            capacity: row.capacity,
        },
        driverOperationallyAvailable: row.driver_is_available,
        vehicleOperationallyAvailable: row.vehicle_is_available,
        eligible: reasons.length === 0,
        eligibilityStatus: reasons.length === 0 ? "ELIGIBLE" : "INELIGIBLE",
        ineligibilityReasons: reasons,
    };
}

async function getDriverEligibility(query, client = pool) {
    if (query.excludeTripId !== undefined) {
        const excludedTrip = await driverRepository.findTripForExclusion(
            client,
            query.excludeTripId,
        );

        if (!exclusionIsValid(excludedTrip, query)) {
            throw new AppError(
                400,
                "excludeTripId must identify an ASSIGNED trip matching the requested schedule and passenger count",
            );
        }
    }

    const rows = await driverRepository.findDriverAvailability({
        client,
        ...query,
    });

    return rows.map((row) => toEligibility(row, query.passengers));
}

module.exports = { getDriverEligibility, toEligibility };
