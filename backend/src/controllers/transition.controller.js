const { AppError } = require("../errors/app-error");
const transitionService = require("../services/transition.service");
const { validateTransitionPayload } = require("../validators/transition.validator");
const { validateTripId } = require("../validators/trip.validator");

async function transition(req, res, next) {
    const tripValidation = validateTripId(req.params.id);
    const bodyValidation = validateTransitionPayload(req.body);

    if (!tripValidation.success || !bodyValidation.success) {
        return next(new AppError(400, "Invalid trip transition details"));
    }

    try {
        const trip = await transitionService.transitionTrip(
            tripValidation.data,
            bodyValidation.data,
            req.user,
        );

        return res.status(200).json({
            success: true,
            data: { trip },
        });
    } catch (error) {
        return next(error);
    }
}

async function activity(req, res, next) {
    const tripValidation = validateTripId(req.params.id);

    if (!tripValidation.success) {
        return next(new AppError(400, "Invalid trip ID"));
    }

    try {
        const activities = await transitionService.listTripActivity(
            tripValidation.data,
            req.user,
        );

        return res.status(200).json({
            success: true,
            data: { activities },
        });
    } catch (error) {
        return next(error);
    }
}

module.exports = { activity, transition };
