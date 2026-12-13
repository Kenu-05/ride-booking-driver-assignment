const { z } = require("zod");

const { TRIP_STATUSES } = require("./trip.validator");

const transitionSchema = z.object({
    status: z.enum(TRIP_STATUSES),
    version: z.number().int().positive(),
});

function validateTransitionPayload(payload) {
    return transitionSchema.safeParse(payload);
}

module.exports = { validateTransitionPayload };
