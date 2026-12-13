function errorHandler(error, req, res, next) {
    if (res.headersSent) {
        return next(error);
    }

    if (error.isOperational && error.statusCode && error.statusCode < 500) {
        return res.status(error.statusCode).json({
            success: false,
            message: error.message,
        });
    }

    console.error("Unhandled application error", error);

    return res.status(500).json({
        success: false,
        message: "Internal server error",
    });
}

module.exports = { errorHandler };
