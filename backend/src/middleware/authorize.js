const { AppError } = require("../errors/app-error");

const SUPPORTED_ROLES = new Set(["DISPATCHER", "DRIVER"]);

function normalizeAllowedRoles(allowedRoles) {
    const roles = allowedRoles.length === 1 && Array.isArray(allowedRoles[0])
        ? allowedRoles[0]
        : allowedRoles;

    if (
        roles.length === 0
        || roles.some((role) => typeof role !== "string" || !SUPPORTED_ROLES.has(role))
    ) {
        throw new TypeError("authorize requires one or more supported roles");
    }

    return new Set(roles);
}

function authorize(...allowedRoles) {
    const roles = normalizeAllowedRoles(allowedRoles);

    return function authorizeRequest(req, res, next) {
        if (!req.user) {
            return next(new AppError(401, "Authentication required"));
        }

        if (!roles.has(req.user.role)) {
            return next(new AppError(403, "Forbidden"));
        }

        return next();
    };
}

module.exports = { authorize, SUPPORTED_ROLES };
