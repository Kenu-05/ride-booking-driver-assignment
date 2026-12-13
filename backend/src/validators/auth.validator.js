const { z } = require("zod");

const loginSchema = z.object({
    username: z.string().trim().min(1).max(100),
    password: z.string().min(1).max(200),
});

function validateLoginPayload(payload) {
    const result = loginSchema.safeParse(payload);

    if (!result.success) {
        return { success: false, error: result.error };
    }

    return { success: true, data: result.data };
}

module.exports = { validateLoginPayload };
