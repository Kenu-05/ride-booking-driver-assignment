const assert = require("node:assert/strict");
const { test } = require("node:test");

const { authorize } = require("../src/middleware/authorize");

function invoke(middleware, user) {
    return new Promise((resolve) => {
        middleware({ user }, {}, (error) => resolve(error || null));
    });
}

test("allows a dispatcher when DISPATCHER is authorized", async () => {
    const error = await invoke(
        authorize("DISPATCHER"),
        { id: 1, role: "DISPATCHER" },
    );

    assert.equal(error, null);
});

test("allows a driver when DRIVER is authorized", async () => {
    const error = await invoke(
        authorize(["DRIVER"]),
        { id: 2, role: "DRIVER", driverId: 2 },
    );

    assert.equal(error, null);
});

test("returns 401 when authentication has not populated req.user", async () => {
    const error = await invoke(authorize("DISPATCHER"), undefined);

    assert.equal(error.statusCode, 401);
    assert.equal(error.message, "Authentication required");
});

test("returns 403 when the authenticated role is not allowed", async () => {
    const error = await invoke(
        authorize("DISPATCHER"),
        { id: 2, role: "DRIVER", driverId: 2 },
    );

    assert.equal(error.statusCode, 403);
    assert.equal(error.message, "Forbidden");
});

test("accepts multiple roles without consulting request body or query data", async () => {
    const error = await invoke(
        authorize("DISPATCHER", "DRIVER"),
        {
            id: 2,
            role: "DRIVER",
            driverId: 2,
            body: { role: "DISPATCHER", userId: 1 },
            query: { role: "DISPATCHER", userId: 1 },
        },
    );

    assert.equal(error, null);
});

test("rejects unsupported authorization roles during route construction", () => {
    assert.throws(() => authorize("ADMIN"), /supported roles/);
});
