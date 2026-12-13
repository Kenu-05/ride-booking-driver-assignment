process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-only-ridedispatch-secret-0123456789";
process.env.JWT_EXPIRES_IN = "1h";

const assert = require("node:assert/strict");
const { after, afterEach, before, beforeEach, test } = require("node:test");
const request = require("supertest");

const app = require("../src/app");
const appPool = require("../src/config/database");
const {
    TEST_DATABASE_NAME,
    setupCommittedTestDatabase,
} = require("../database-tests/helpers/database");

let testDatabase;
let dispatcherToken;
let driverToken;
let ids;

const schedule = {
    start: "2026-12-18T10:00:00+05:30",
    end: "2026-12-18T11:00:00+05:30",
};

async function login(username) {
    const response = await request(app)
        .post("/api/auth/login")
        .send({ username, password: "Demo@12345" });

    assert.equal(response.status, 200);
    return response.body.data.token;
}

async function loadIds(client) {
    const result = await client.query(
        `SELECT
            (SELECT id FROM users WHERE username = 'dispatcher1') AS dispatcher_id,
            (SELECT id FROM users WHERE username = 'driver1') AS driver_one_user_id,
            (SELECT id FROM users WHERE username = 'driver2') AS driver_two_user_id,
            (SELECT id FROM drivers WHERE user_id = (SELECT id FROM users WHERE username = 'driver1')) AS driver_one_id,
            (SELECT id FROM drivers WHERE user_id = (SELECT id FROM users WHERE username = 'driver2')) AS driver_two_id,
            (SELECT id FROM drivers WHERE user_id = (SELECT id FROM users WHERE username = 'driver3')) AS driver_three_id,
            (SELECT vehicle_id FROM drivers WHERE user_id = (SELECT id FROM users WHERE username = 'driver1')) AS vehicle_one_id,
            (SELECT vehicle_id FROM drivers WHERE user_id = (SELECT id FROM users WHERE username = 'driver2')) AS vehicle_two_id`,
    );

    return result.rows[0];
}

async function insertTrip(client, {
    driverId,
    vehicleId,
    status = "ASSIGNED",
    start = schedule.start,
    end = schedule.end,
    passengers = 2,
}) {
    const result = await client.query(
        `INSERT INTO trips (
            pickup,
            dropoff,
            passenger_count,
            scheduled_start,
            estimated_end,
            pickup_latitude,
            pickup_longitude,
            dropoff_latitude,
            dropoff_longitude,
            driver_id,
            vehicle_id,
            status,
            version,
            created_by
        )
        VALUES ('Availability Test Pickup', 'Availability Test Dropoff', $1, $2, $3,
                6.9271, 79.8612, 6.8500, 79.8650, $4, $5, $6, 1, $7)
        RETURNING id, reference`,
        [passengers, start, end, driverId, vehicleId, status, ids.dispatcher_id],
    );

    return result.rows[0];
}

function findDriver(response, driverId) {
    return response.body.data.drivers.find((driver) => driver.driverId === driverId);
}

before(async () => {
    const result = await appPool.query("SELECT current_database() AS database_name");
    assert.equal(result.rows[0].database_name, TEST_DATABASE_NAME);
});

beforeEach(async () => {
    testDatabase = await setupCommittedTestDatabase();
    ids = await loadIds(testDatabase.client);
    dispatcherToken = await login("dispatcher1");
    driverToken = await login("driver1");
});

afterEach(async () => {
    if (testDatabase) {
        await testDatabase.close();
        testDatabase = undefined;
    }
});

after(async () => {
    await appPool.end();
});

test("DRV-01 returns eligible and operationally unavailable drivers", async () => {
    const response = await request(app)
        .get("/api/drivers")
        .query({ ...schedule, passengers: 2 })
        .set("Authorization", `Bearer ${dispatcherToken}`);

    assert.equal(response.status, 200);
    assert.equal(response.body.data.drivers.length, 3);

    const driverOne = findDriver(response, ids.driver_one_id);
    const driverThree = findDriver(response, ids.driver_three_id);
    assert.equal(driverOne.eligible, true);
    assert.equal(driverOne.eligibilityStatus, "ELIGIBLE");
    assert.equal(driverOne.vehicle.capacity, 2);
    assert.equal(driverThree.eligible, false);
    assert.ok(driverThree.ineligibilityReasons.some((reason) => reason.code === "DRIVER_UNAVAILABLE"));
});

test("DRV-02 reports insufficient capacity", async () => {
    const response = await request(app)
        .get("/api/drivers")
        .query({ ...schedule, passengers: 5 })
        .set("Authorization", `Bearer ${dispatcherToken}`);

    assert.equal(response.status, 200);
    assert.ok(findDriver(response, ids.driver_one_id).ineligibilityReasons
        .some((reason) => reason.code === "INSUFFICIENT_CAPACITY"));
    assert.ok(findDriver(response, ids.driver_two_id).ineligibilityReasons
        .some((reason) => reason.code === "INSUFFICIENT_CAPACITY"));
});

test("DRV-03 reports unavailable drivers and vehicles", async () => {
    await testDatabase.client.query(
        "UPDATE drivers SET is_available = false WHERE id = $1",
        [ids.driver_one_id],
    );
    await testDatabase.client.query(
        "UPDATE vehicles SET is_available = false WHERE id = $1",
        [ids.vehicle_two_id],
    );

    const response = await request(app)
        .get("/api/drivers")
        .query({ ...schedule, passengers: 2 })
        .set("Authorization", `Bearer ${dispatcherToken}`);

    assert.equal(response.status, 200);
    assert.ok(findDriver(response, ids.driver_one_id).ineligibilityReasons
        .some((reason) => reason.code === "DRIVER_UNAVAILABLE"));
    assert.ok(findDriver(response, ids.driver_two_id).ineligibilityReasons
        .some((reason) => reason.code === "VEHICLE_UNAVAILABLE"));
});

test("DRV-04 rejects overlapping active bookings and allows back-to-back bookings", async () => {
    const trip = await insertTrip(testDatabase.client, {
        driverId: ids.driver_one_id,
        vehicleId: ids.vehicle_one_id,
    });

    const overlapping = await request(app)
        .get("/api/drivers")
        .query({
            start: "2026-12-18T10:30:00+05:30",
            end: "2026-12-18T11:30:00+05:30",
            passengers: 2,
        })
        .set("Authorization", `Bearer ${dispatcherToken}`);
    const backToBack = await request(app)
        .get("/api/drivers")
        .query({
            start: schedule.end,
            end: "2026-12-18T12:00:00+05:30",
            passengers: 2,
        })
        .set("Authorization", `Bearer ${dispatcherToken}`);

    assert.equal(overlapping.status, 200);
    const blocked = findDriver(overlapping, ids.driver_one_id);
    assert.equal(blocked.eligible, false);
    assert.ok(blocked.ineligibilityReasons.some((reason) => reason.code === "DRIVER_BOOKED"));
    assert.ok(blocked.ineligibilityReasons.some((reason) => reason.code === "VEHICLE_BOOKED"));
    assert.equal(blocked.ineligibilityReasons.find((reason) => reason.code === "DRIVER_BOOKED")
        .conflictingTrips[0].reference, trip.reference);
    assert.equal(findDriver(backToBack, ids.driver_one_id).eligible, true);
});

test("DRV-05 ignores completed and cancelled trips but blocks IN_PROGRESS trips", async () => {
    await insertTrip(testDatabase.client, {
        driverId: ids.driver_one_id,
        vehicleId: ids.vehicle_one_id,
        status: "COMPLETED",
    });
    await insertTrip(testDatabase.client, {
        driverId: ids.driver_two_id,
        vehicleId: ids.vehicle_two_id,
        status: "CANCELLED",
    });
    await insertTrip(testDatabase.client, {
        driverId: ids.driver_two_id,
        vehicleId: ids.vehicle_two_id,
        status: "IN_PROGRESS",
    });

    const response = await request(app)
        .get("/api/drivers")
        .query({
            start: "2026-12-18T10:30:00+05:30",
            end: "2026-12-18T10:45:00+05:30",
            passengers: 2,
        })
        .set("Authorization", `Bearer ${dispatcherToken}`);

    assert.equal(response.status, 200);
    assert.equal(findDriver(response, ids.driver_one_id).eligible, true);
    assert.ok(findDriver(response, ids.driver_two_id).ineligibilityReasons
        .some((reason) => reason.code === "DRIVER_BOOKED"));
});

test("DRV-06 excludes a validated assigned trip for reassignment preview", async () => {
    const trip = await insertTrip(testDatabase.client, {
        driverId: ids.driver_one_id,
        vehicleId: ids.vehicle_one_id,
    });

    const response = await request(app)
        .get("/api/drivers")
        .query({ ...schedule, passengers: 2, excludeTripId: trip.id })
        .set("Authorization", `Bearer ${dispatcherToken}`);

    assert.equal(response.status, 200);
    assert.equal(findDriver(response, ids.driver_one_id).eligible, true);
});

test("DRV-07 rejects invalid exclusion parameters", async () => {
    const requested = await testDatabase.client.query(
        "SELECT id FROM trips WHERE status = 'REQUESTED' ORDER BY id LIMIT 1",
    );
    const cases = [
        { excludeTripId: 999999 },
        { excludeTripId: requested.rows[0].id },
    ];

    const assigned = await insertTrip(testDatabase.client, {
        driverId: ids.driver_one_id,
        vehicleId: ids.vehicle_one_id,
    });
    cases.push({ excludeTripId: assigned.id, passengers: 3 });

    for (const values of cases) {
        const response = await request(app)
            .get("/api/drivers")
            .query({ ...schedule, passengers: 2, ...values })
            .set("Authorization", `Bearer ${dispatcherToken}`);
        assert.equal(response.status, 400);
    }
});

test("DRV-08 returns clear reasons when no driver is eligible", async () => {
    await testDatabase.client.query("UPDATE drivers SET is_available = false");

    const response = await request(app)
        .get("/api/drivers")
        .query({ ...schedule, passengers: 2 })
        .set("Authorization", `Bearer ${dispatcherToken}`);

    assert.equal(response.status, 200);
    assert.equal(response.body.data.drivers.every((driver) => driver.eligible === false), true);
    assert.equal(response.body.data.drivers.every((driver) => driver.ineligibilityReasons.length > 0), true);
});

test("DRV-09 validates timestamps and passenger counts", async () => {
    const cases = [
        { ...schedule, passengers: 0 },
        { ...schedule, passengers: -1 },
        { ...schedule, passengers: 1.5 },
        { ...schedule, start: "not-a-time" },
        { ...schedule, end: "2026-12-18T09:00:00+05:30" },
        { start: "2026-12-18T10:00:00", end: schedule.end, passengers: 2 },
    ];

    for (const query of cases) {
        const response = await request(app)
            .get("/api/drivers")
            .query(query)
            .set("Authorization", `Bearer ${dispatcherToken}`);
        assert.equal(response.status, 400);
    }
});

test("DRV-10 enforces authentication and dispatcher-only access", async () => {
    const missing = await request(app)
        .get("/api/drivers")
        .query({ ...schedule, passengers: 2 });
    const driver = await request(app)
        .get("/api/drivers")
        .query({ ...schedule, passengers: 2 })
        .set("Authorization", `Bearer ${driverToken}`);

    assert.equal(missing.status, 401);
    assert.equal(driver.status, 403);
});

test("DRV-11 keeps eligibility previews read-only", async () => {
    const before = await testDatabase.client.query(
        `SELECT id, status, driver_id, vehicle_id, version
         FROM trips ORDER BY id`,
    );

    const response = await request(app)
        .get("/api/drivers")
        .query({ ...schedule, passengers: 2 })
        .set("Authorization", `Bearer ${dispatcherToken}`);

    assert.equal(response.status, 200);
    const after = await testDatabase.client.query(
        `SELECT id, status, driver_id, vehicle_id, version
         FROM trips ORDER BY id`,
    );
    assert.deepEqual(after.rows, before.rows);
});
