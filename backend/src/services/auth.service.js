const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");

const { getJwtConfig } = require("../config/auth");
const { AppError } = require("../errors/app-error");
const { findUserForLogin } = require("../repositories/user.repository");

const INVALID_CREDENTIALS = "Invalid username or password";

function toSafeUser(user) {
    return {
        id: user.id,
        fullName: user.full_name,
        username: user.username,
        role: user.role,
        driverId: user.driver_id || null,
    };
}

async function login(credentials) {
    const jwtConfig = getJwtConfig();
    const user = await findUserForLogin(credentials.username);
    let passwordMatches = false;

    if (user) {
        try {
            passwordMatches = await bcrypt.compare(credentials.password, user.password_hash);
        } catch (error) {
            console.error("Password verification failed", error);
        }
    }

    if (!user || !passwordMatches) {
        throw new AppError(401, INVALID_CREDENTIALS);
    }

    const token = jwt.sign(
        {
            sub: String(user.id),
            userId: user.id,
            role: user.role,
        },
        jwtConfig.secret,
        {
            algorithm: "HS256",
            expiresIn: jwtConfig.expiresIn,
        },
    );

    return {
        token,
        user: toSafeUser(user),
    };
}

module.exports = { login, toSafeUser };
