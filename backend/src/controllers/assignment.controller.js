const { AppError } = require("../errors/app-error");
const assignmentService = require("../services/assignment.service");
const { validateAssignmentPayload } = require("../validators/assignment.validator");
const { validateTripId } = require("../validators/trip.validator");

async function assign(req, res, next) {
    const tripValidation = validateTripId(req.params.id);
    const bodyValidation = validateAssignmentPayload(req.body);

    if (!tripValidation.success || !bodyValidation.success) {
        return next(new AppError(400, "Invalid assignment details"));
    }

    try {
        const trip = await assignmentService.assignTrip(
            tripValidation.data,
            bodyValidation.data,
            req.user.id,
        );

        return res.status(200).json({
            success: true,
            data: { trip },
        });
    } catch (error) {
        return next(error);
    }
}

module.exports = { assign };
