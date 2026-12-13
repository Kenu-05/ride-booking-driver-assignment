const jwt = require("jsonwebtoken");

const { getJwtConfig } = require("../config/auth");
const { AppError } = require("../errors/app-error");
const { findUserById } = require("../repositories/user.repository");
const { toSafeUser } = require("../services/auth.service");

const INVALID_TOKEN_MESSAGE = "Invalid or expired token";

function unauthorized() {
    return new AppError(401, INVALID_TOKEN_MESSAGE);
}

function extractBearerToken(header) {
    if (typeof header !== "string") {
        return null;
    }

    const match = header.match(/^Bearer\s+(\S+)$/i);
    return match ? match[1] : null;
}

async function authenticate(req, res, next) {
    const token = extractBearerToken(req.get("authorization"));

    if (!token) {
        return next(unauthorized());
    }

    let payload;
    try {
        const jwtConfig = getJwtConfig();
        payload = jwt.verify(token, jwtConfig.secret, {
            algorithms: ["HS256"],
        });
    } catch (error) {
        if (error instanceof AppError && error.statusCode >= 500) {
            return next(error);
        }

        return next(unauthorized());
    }

    const userId = payload && payload.userId;
    if (
        !payload
        || typeof payload !== "object"
        || !Number.isSafeInteger(userId)
        || userId < 1
        || payload.sub !== String(userId)
    ) {
        return next(unauthorized());
    }

    try {
        const user = await findUserById(userId);

        if (!user) {
            return next(unauthorized());
        }

        req.user = toSafeUser(user);
        return next();
    } catch (error) {
        return next(error);
    }
}

module.exports = { authenticate, extractBearerToken };
