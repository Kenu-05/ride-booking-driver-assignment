const { AppError } = require("../errors/app-error");
const authService = require("../services/auth.service");
const { validateLoginPayload } = require("../validators/auth.validator");

async function login(req, res, next) {
    const validation = validateLoginPayload(req.body);

    if (!validation.success) {
        return next(new AppError(400, "Username and password are required"));
    }

    try {
        const result = await authService.login(validation.data);

        return res.status(200).json({
            success: true,
            data: result,
        });
    } catch (error) {
        return next(error);
    }
}

function me(req, res) {
    return res.status(200).json({
        success: true,
        data: {
            user: req.user,
        },
    });
}

module.exports = { login, me };
