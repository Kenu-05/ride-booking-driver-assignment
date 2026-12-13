const { z } = require("zod");

const TRIP_STATUSES = ["REQUESTED", "ASSIGNED", "IN_PROGRESS", "COMPLETED", "CANCELLED"];

const timezoneAwareIsoTimestamp = z.string().datetime({ offset: true });

const serviceDate = z.string().refine((value) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return false;
    }

    const [year, month, day] = value.split("-").map(Number);
    const parsed = new Date(`${value}T00:00:00.000Z`);

    return parsed.getUTCFullYear() === year
        && parsed.getUTCMonth() + 1 === month
        && parsed.getUTCDate() === day;
}, "date must be a real YYYY-MM-DD calendar date");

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

const listTripsQuerySchema = z.object({
    status: z.enum(TRIP_STATUSES).optional(),
    date: serviceDate.optional(),
});

const tripIdSchema = z.string()
    .regex(/^[1-9]\d*$/)
    .transform(Number)
    .refine(Number.isSafeInteger, "trip ID must be a positive integer");

function validateListTripsQuery(query) {
    return listTripsQuerySchema.safeParse(query);
}

function validateTripId(value) {
    return tripIdSchema.safeParse(value);
}

module.exports = {
    TRIP_STATUSES,
    validateCreateTripPayload,
    validateListTripsQuery,
    validateTripId,
};
