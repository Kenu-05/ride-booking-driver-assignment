const { AppError } = require("../errors/app-error");
const tripService = require("../services/trip.service");
const { validateCreateTripPayload } = require("../validators/trip.validator");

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

module.exports = { create };
