class AppError extends Error {
    constructor(statusCode, message, details = undefined) {
        super(message);
        this.name = "AppError";
        this.statusCode = statusCode;
        this.isOperational = true;
        this.details = details;
    }
}

module.exports = { AppError };
