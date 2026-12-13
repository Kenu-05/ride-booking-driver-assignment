const { z } = require("zod");

const positiveInteger = z.number().int().positive();

const assignmentSchema = z.object({
    driverId: positiveInteger,
    version: positiveInteger,
});

function validateAssignmentPayload(payload) {
    return assignmentSchema.safeParse(payload);
}

module.exports = { validateAssignmentPayload };
