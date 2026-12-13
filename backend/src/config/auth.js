const dotenv = require("dotenv");

const { AppError } = require("../errors/app-error");

dotenv.config();

const MIN_SECRET_LENGTH = 32;
const INSECURE_SECRETS = new Set([
    "secret",
    "jwt_secret",
    "change_me",
    "change-me",
    "your-secret",
    "your-jwt-secret",
]);

function getJwtConfig() {
    const secret = process.env.JWT_SECRET;
    const expiresIn = process.env.JWT_EXPIRES_IN;
    const normalizedSecret = secret ? secret.trim().toLowerCase() : "";

    if (
        !secret
        || secret.length < MIN_SECRET_LENGTH
        || INSECURE_SECRETS.has(normalizedSecret)
        || /^(.)(\1)+$/.test(secret)
    ) {
        throw new AppError(500, "Authentication is not configured securely");
    }

    if (!expiresIn || !expiresIn.trim()) {
        throw new AppError(500, "Authentication expiry is not configured");
    }

    return { secret, expiresIn: expiresIn.trim() };
}

module.exports = { getJwtConfig };
