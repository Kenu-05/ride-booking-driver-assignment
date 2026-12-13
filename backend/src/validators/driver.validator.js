const { z } = require("zod");

const timezoneAwareIsoTimestamp = z.string().datetime({ offset: true });

const positiveIntegerString = z.string()
    .regex(/^[1-9]\d*$/)
    .transform(Number)
    .refine(Number.isSafeInteger, "value must be a positive integer");

const driverAvailabilityQuerySchema = z.object({
    start: timezoneAwareIsoTimestamp,
    end: timezoneAwareIsoTimestamp,
    passengers: z.string()
        .regex(/^\d+$/)
        .transform(Number)
        .refine((value) => Number.isSafeInteger(value) && value > 0, "passengers must be a positive integer"),
    excludeTripId: positiveIntegerString.optional(),
}).superRefine((query, context) => {
    if (new Date(query.end) <= new Date(query.start)) {
        context.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["end"],
            message: "end must be greater than start",
        });
    }
});

function validateDriverAvailabilityQuery(query) {
    return driverAvailabilityQuerySchema.safeParse(query);
}

module.exports = { validateDriverAvailabilityQuery };
