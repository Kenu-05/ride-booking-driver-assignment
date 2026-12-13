const { AppError } = require("../errors/app-error");
const driverService = require("../services/driver.service");
const { validateDriverAvailabilityQuery } = require("../validators/driver.validator");

async function listAvailability(req, res, next) {
    const validation = validateDriverAvailabilityQuery(req.query);

    if (!validation.success) {
        return next(new AppError(400, "Invalid driver availability query"));
    }

    try {
        const drivers = await driverService.getDriverEligibility(validation.data);

        return res.status(200).json({
            success: true,
            data: { drivers },
        });
    } catch (error) {
        return next(error);
    }
}

module.exports = { listAvailability };
