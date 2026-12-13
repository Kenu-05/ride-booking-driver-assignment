process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-only-ridedispatch-secret-0123456789";
process.env.JWT_EXPIRES_IN = "1h";

const assert = require("node:assert/strict");
const { after, afterEach, before, beforeEach, test } = require("node:test");
const request = require("supertest");

const app = require("../src/app");
const appPool = require("../src/config/database");
const tripRepository = require("../src/repositories/trip.repository");
const {
    TEST_DATABASE_NAME,
    setupCommittedTestDatabase,
} = require("../database-tests/helpers/database");

let testDatabase;
let dispatcherToken;
let driverOneToken;
let driverTwoToken;
let fixture;

const basePayload = {
    pickup: "Trip Test Pickup",
    dropoff: "Trip Test Dropoff",
    passengerCount: 2,
    scheduledStart: "2026-12-18T10:00:00+05:30",
    estimatedEnd: "2026-12-18T11:00:00+05:30",
};

async function login(username) {
    const response = await request(app)
        .post("/api/auth/login")
        .send({ username, password: "Demo@12345" });

    assert.equal(response.status, 200);
    return response.body.data;
}

async function insertAssignedFixture(client, values) {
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
        VALUES ($1, $2, 2, $3, $4, 6.9271, 79.8612, 6.8500, 79.8650, $5, $6, 'ASSIGNED', 1, $7)
        RETURNING id`,
        [
            values.pickup,
            values.dropoff,
            values.scheduledStart,
            values.estimatedEnd,
            values.driverId,
            values.vehicleId,
            values.createdBy,
        ],
    );

    return result.rows[0].id;
}

async function createAssignedFixtures(client) {
    const users = await client.query(
        `SELECT
            (SELECT id FROM users WHERE username = $1) AS dispatcher_id,
            (SELECT d.id FROM drivers d JOIN users u ON u.id = d.user_id WHERE u.username = $2) AS driver_one_id,
            (SELECT d.vehicle_id FROM drivers d JOIN users u ON u.id = d.user_id WHERE u.username = $2) AS vehicle_one_id,
            (SELECT d.id FROM drivers d JOIN users u ON u.id = d.user_id WHERE u.username = $3) AS driver_two_id,
            (SELECT d.vehicle_id FROM drivers d JOIN users u ON u.id = d.user_id WHERE u.username = $3) AS vehicle_two_id,
            (SELECT d.id FROM drivers d JOIN users u ON u.id = d.user_id WHERE u.username = $4) AS driver_three_id,
            (SELECT d.vehicle_id FROM drivers d JOIN users u ON u.id = d.user_id WHERE u.username = $4) AS vehicle_three_id`,
        ["dispatcher1", "driver1", "driver2", "driver3"],
    );
    const ids = users.rows[0];

    await client.query("BEGIN");
    const driverOneTripId = await insertAssignedFixture(client, {
        pickup: "Assigned Driver One Pickup",
        dropoff: "Assigned Driver One Dropoff",
        scheduledStart: "2026-12-16T13:00:00+05:30",
        estimatedEnd: "2026-12-16T14:00:00+05:30",
        driverId: ids.driver_one_id,
        vehicleId: ids.vehicle_one_id,
        createdBy: ids.dispatcher_id,
    });
    const driverTwoTripId = await insertAssignedFixture(client, {
        pickup: "Assigned Driver Two Pickup",
        dropoff: "Assigned Driver Two Dropoff",
        scheduledStart: "2026-12-17T13:00:00+05:30",
        estimatedEnd: "2026-12-17T14:00:00+05:30",
        driverId: ids.driver_two_id,
        vehicleId: ids.vehicle_two_id,
        createdBy: ids.dispatcher_id,
    });
    const boundaryTripId = await insertAssignedFixture(client, {
        pickup: "Colombo Late Pickup",
        dropoff: "Colombo Late Dropoff",
        scheduledStart: "2026-12-16T23:30:00+05:30",
        estimatedEnd: "2026-12-17T00:30:00+05:30",
        driverId: ids.driver_three_id,
        vehicleId: ids.vehicle_three_id,
        createdBy: ids.dispatcher_id,
    });
    await client.query("COMMIT");

    return {
        dispatcherId: ids.dispatcher_id,
        driverOneId: ids.driver_one_id,
        vehicleOneId: ids.vehicle_one_id,
        driverTwoId: ids.driver_two_id,
        vehicleTwoId: ids.vehicle_two_id,
        driverThreeId: ids.driver_three_id,
        vehicleThreeId: ids.vehicle_three_id,
        driverOneTripId,
        driverTwoTripId,
        boundaryTripId,
    };
}

before(async () => {
    const connection = await appPool.query("SELECT current_database() AS database_name");
    assert.equal(connection.rows[0].database_name, TEST_DATABASE_NAME);
});

beforeEach(async () => {
    testDatabase = await setupCommittedTestDatabase();
    fixture = await createAssignedFixtures(testDatabase.client);
    dispatcherToken = (await login("dispatcher1")).token;
    driverOneToken = (await login("driver1")).token;
    driverTwoToken = (await login("driver2")).token;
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

test("TRIP-01 creates a dispatcher trip and records its CREATED activity", async () => {
    const response = await request(app)
        .post("/api/trips")
        .set("Authorization", `Bearer ${dispatcherToken}`)
        .send(basePayload);

    assert.equal(response.status, 201);
    const trip = response.body.data.trip;
    assert.match(trip.reference, /^TRIP-\d{8}$/);
    assert.equal(trip.status, "REQUESTED");
    assert.equal(trip.version, 1);
    assert.equal(trip.driverId, null);
    assert.equal(trip.vehicleId, null);
    assert.equal(trip.createdBy, fixture.dispatcherId);

    const persisted = await testDatabase.client.query(
        `SELECT
            t.status,
            t.version,
            t.driver_id,
            t.vehicle_id,
            a.event_type,
            a.actor_id,
            a.created_at
         FROM trips t
         JOIN trip_activity a ON a.trip_id = t.id
         WHERE t.id = $1`,
        [trip.id],
    );
    assert.equal(persisted.rowCount, 1);
    assert.equal(persisted.rows[0].status, "REQUESTED");
    assert.equal(persisted.rows[0].version, 1);
    assert.equal(persisted.rows[0].driver_id, null);
    assert.equal(persisted.rows[0].vehicle_id, null);
    assert.equal(persisted.rows[0].event_type, "CREATED");
    assert.equal(persisted.rows[0].actor_id, fixture.dispatcherId);
    assert.ok(persisted.rows[0].created_at);
});

test("TRIP-02 rejects missing and invalid creation fields", async () => {
    const cases = [
        {},
        { ...basePayload, pickup: "   " },
        { ...basePayload, dropoff: "" },
        { ...basePayload, passengerCount: undefined },
    ];

    for (const payload of cases) {
        const response = await request(app)
            .post("/api/trips")
            .set("Authorization", `Bearer ${dispatcherToken}`)
            .send(payload);
        assert.equal(response.status, 400);
    }
});

test("TRIP-03 rejects zero, negative, and fractional passenger counts", async () => {
    for (const passengerCount of [0, -1, 1.5]) {
        const response = await request(app)
            .post("/api/trips")
            .set("Authorization", `Bearer ${dispatcherToken}`)
            .send({ ...basePayload, passengerCount });
        assert.equal(response.status, 400);
    }
});

test("TRIP-04 rejects invalid timestamps and non-chronological intervals", async () => {
    const cases = [
        { scheduledStart: "not-a-timestamp" },
        { scheduledStart: "2026-12-18T10:00:00", estimatedEnd: "2026-12-18T11:00:00Z" },
        { scheduledStart: "2026-12-18T11:00:00+05:30", estimatedEnd: "2026-12-18T10:00:00+05:30" },
    ];

    for (const overrides of cases) {
        const response = await request(app)
            .post("/api/trips")
            .set("Authorization", `Bearer ${dispatcherToken}`)
            .send({ ...basePayload, ...overrides });
        assert.equal(response.status, 400);
    }
});

test("TRIP-05 requires authentication and dispatcher authorization for creation", async () => {
    const missing = await request(app).post("/api/trips").send(basePayload);
    const driver = await request(app)
        .post("/api/trips")
        .set("Authorization", `Bearer ${driverOneToken}`)
        .send(basePayload);

    assert.equal(missing.status, 401);
    assert.equal(driver.status, 403);
});

test("TRIP-06 ignores client role, actor, and assignment fields", async () => {
    const response = await request(app)
        .post("/api/trips")
        .set("Authorization", `Bearer ${dispatcherToken}`)
        .send({
            ...basePayload,
            role: "DRIVER",
            actorId: 999999,
            createdBy: 999999,
            driverId: fixture.driverTwoId,
            vehicleId: fixture.vehicleTwoId,
            status: "ASSIGNED",
            version: 99,
        });

    assert.equal(response.status, 201);
    assert.equal(response.body.data.trip.createdBy, fixture.dispatcherId);
    assert.equal(response.body.data.trip.status, "REQUESTED");
    assert.equal(response.body.data.trip.version, 1);
    assert.equal(response.body.data.trip.driverId, null);
    assert.equal(response.body.data.trip.vehicleId, null);
});

test("TRIP-07 rolls back trip insertion when activity insertion fails", async () => {
    const before = await testDatabase.client.query("SELECT count(*)::int AS count FROM trips");
    const originalInsertActivity = tripRepository.insertCreatedActivity;
    const originalConsoleError = console.error;
    tripRepository.insertCreatedActivity = async () => {
        throw new Error("forced activity failure for rollback test");
    };
    console.error = () => {};

    try {
        const response = await request(app)
            .post("/api/trips")
            .set("Authorization", `Bearer ${dispatcherToken}`)
            .send(basePayload);
        assert.equal(response.status, 500);
        assert.deepEqual(response.body, {
            success: false,
            message: "Internal server error",
        });
    } finally {
        tripRepository.insertCreatedActivity = originalInsertActivity;
        console.error = originalConsoleError;
    }

    const after = await testDatabase.client.query("SELECT count(*)::int AS count FROM trips");
    assert.equal(after.rows[0].count, before.rows[0].count);
});

test("TRIP-08 lists all trips for dispatchers", async () => {
    const response = await request(app)
        .get("/api/trips")
        .set("Authorization", `Bearer ${dispatcherToken}`);

    assert.equal(response.status, 200);
    assert.equal(response.body.data.trips.length, 6);
    assert.equal(response.body.data.trips[0].scheduledStart <= response.body.data.trips[1].scheduledStart, true);
});

test("TRIP-09 applies status, date, and combined filters", async () => {
    const status = await request(app)
        .get("/api/trips?status=ASSIGNED")
        .set("Authorization", `Bearer ${dispatcherToken}`);
    const date = await request(app)
        .get("/api/trips?date=2026-12-16")
        .set("Authorization", `Bearer ${dispatcherToken}`);
    const combined = await request(app)
        .get("/api/trips?status=ASSIGNED&date=2026-12-16")
        .set("Authorization", `Bearer ${dispatcherToken}`);

    assert.equal(status.status, 200);
    assert.equal(status.body.data.trips.length, 3);
    assert.equal(date.status, 200);
    assert.equal(date.body.data.trips.length, 5);
    assert.equal(combined.status, 200);
    assert.equal(combined.body.data.trips.length, 2);
});

test("TRIP-10 applies Asia/Colombo service-date boundaries", async () => {
    const previousDay = await request(app)
        .get("/api/trips?date=2026-12-16")
        .set("Authorization", `Bearer ${dispatcherToken}`);
    const nextDay = await request(app)
        .get("/api/trips?date=2026-12-17")
        .set("Authorization", `Bearer ${dispatcherToken}`);

    assert.equal(previousDay.status, 200);
    assert.equal(nextDay.status, 200);
    assert.equal(previousDay.body.data.trips.some((trip) => trip.id === fixture.boundaryTripId), true);
    assert.equal(nextDay.body.data.trips.some((trip) => trip.id === fixture.boundaryTripId), false);
});

test("TRIP-11 restricts driver listings to currently assigned trips", async () => {
    const response = await request(app)
        .get("/api/trips")
        .set("Authorization", `Bearer ${driverOneToken}`);

    assert.equal(response.status, 200);
    assert.deepEqual(response.body.data.trips.map((trip) => trip.id), [fixture.driverOneTripId]);
    assert.equal(response.body.data.trips[0].driverId, fixture.driverOneId);
});

test("TRIP-12 returns own driver details and denies unassigned or other-driver trips", async () => {
    const own = await request(app)
        .get(`/api/trips/${fixture.driverOneTripId}`)
        .set("Authorization", `Bearer ${driverOneToken}`);
    const otherDriver = await request(app)
        .get(`/api/trips/${fixture.driverTwoTripId}`)
        .set("Authorization", `Bearer ${driverOneToken}`);
    const unassigned = await request(app)
        .get("/api/trips/1")
        .set("Authorization", `Bearer ${driverOneToken}`);

    assert.equal(own.status, 200);
    assert.equal(own.body.data.trip.driverId, fixture.driverOneId);
    assert.equal(own.body.data.trip.driver.id, fixture.driverOneId);
    assert.equal(own.body.data.trip.vehicle.id, fixture.vehicleOneId);
    assert.equal(otherDriver.status, 404);
    assert.equal(unassigned.status, 404);
});

test("TRIP-13 handles nonexistent IDs, invalid IDs, and invalid filters", async () => {
    const nonexistent = await request(app)
        .get("/api/trips/999999")
        .set("Authorization", `Bearer ${dispatcherToken}`);
    const invalid = await request(app)
        .get("/api/trips/0")
        .set("Authorization", `Bearer ${dispatcherToken}`);
    const malformed = await request(app)
        .get("/api/trips/not-an-id")
        .set("Authorization", `Bearer ${dispatcherToken}`);
    const invalidStatus = await request(app)
        .get("/api/trips?status=INVALID")
        .set("Authorization", `Bearer ${dispatcherToken}`);
    const invalidDate = await request(app)
        .get("/api/trips?date=2026-02-30")
        .set("Authorization", `Bearer ${dispatcherToken}`);

    assert.equal(nonexistent.status, 404);
    assert.equal(invalid.status, 400);
    assert.equal(malformed.status, 400);
    assert.equal(invalidStatus.status, 400);
    assert.equal(invalidDate.status, 400);
});
