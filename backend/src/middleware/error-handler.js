function errorHandler(error, req, res, next) {
    if (res.headersSent) {
        return next(error);
    }

    if (error.isOperational && error.statusCode && error.statusCode < 500) {
        const response = {
            success: false,
            message: error.message,
        };

        if (error.details !== undefined) {
            response.details = error.details;
        }

        return res.status(error.statusCode).json(response);
    }

    console.error("Unhandled application error", error);

    return res.status(500).json({
        success: false,
        message: "Internal server error",
    });
}

module.exports = { errorHandler };
