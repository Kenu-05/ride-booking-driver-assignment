const { z } = require("zod");

const timezoneAwareIsoTimestamp = z.string().datetime({ offset: true });

const createTripSchema = z.object({
    pickup: z.string().trim().min(1).max(500),
    dropoff: z.string().trim().min(1).max(500),
    passengerCount: z.number().int().positive(),
    scheduledStart: timezoneAwareIsoTimestamp,
    estimatedEnd: timezoneAwareIsoTimestamp,
}).superRefine((trip, context) => {
    if (new Date(trip.estimatedEnd) <= new Date(trip.scheduledStart)) {
        context.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["estimatedEnd"],
            message: "estimatedEnd must be greater than scheduledStart",
        });
    }
});

function validateCreateTripPayload(payload) {
    return createTripSchema.safeParse(payload);
}

module.exports = { validateCreateTripPayload };
