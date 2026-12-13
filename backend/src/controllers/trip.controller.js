const { AppError } = require("../errors/app-error");
const tripService = require("../services/trip.service");
const {
    validateCreateTripPayload,
    validateListTripsQuery,
    validateTripId,
} = require("../validators/trip.validator");

async function create(req, res, next) {
    const validation = validateCreateTripPayload(req.body);

    if (!validation.success) {
        return next(new AppError(400, "Invalid trip details"));
    }

    try {
        const trip = await tripService.createTrip(validation.data, req.user.id);

        return res.status(201).json({
            success: true,
            data: { trip },
        });
    } catch (error) {
        return next(error);
    }
}

async function list(req, res, next) {
    const validation = validateListTripsQuery(req.query);

    if (!validation.success) {
        return next(new AppError(400, "Invalid trip filters"));
    }

    try {
        const trips = await tripService.listTrips(validation.data, req.user);

        return res.status(200).json({
            success: true,
            data: { trips },
        });
    } catch (error) {
        return next(error);
    }
}

async function getById(req, res, next) {
    const validation = validateTripId(req.params.id);

    if (!validation.success) {
        return next(new AppError(400, "Invalid trip ID"));
    }

    try {
        const trip = await tripService.getTrip(validation.data, req.user);

        return res.status(200).json({
            success: true,
            data: { trip },
        });
    } catch (error) {
        return next(error);
    }
}

module.exports = { create, getById, list };
