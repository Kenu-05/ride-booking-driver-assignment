process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-only-ridedispatch-secret-0123456789";
process.env.JWT_EXPIRES_IN = "1h";

const assert = require("node:assert/strict");
const { after, afterEach, before, beforeEach, test } = require("node:test");
const request = require("supertest");

const app = require("../src/app");
const appPool = require("../src/config/database");
const assignmentRepository = require("../src/repositories/assignment.repository");
const {
    TEST_DATABASE_NAME,
    setupCommittedTestDatabase,
} = require("../database-tests/helpers/database");

let testDatabase;
let dispatcherOneToken;
let dispatcherTwoToken;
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
            (SELECT id FROM users WHERE username = 'dispatcher1') AS dispatcher_one_id,
            (SELECT id FROM users WHERE username = 'dispatcher2') AS dispatcher_two_id,
            (SELECT id FROM drivers WHERE user_id = (SELECT id FROM users WHERE username = 'driver1')) AS driver_one_id,
            (SELECT id FROM drivers WHERE user_id = (SELECT id FROM users WHERE username = 'driver2')) AS driver_two_id,
            (SELECT vehicle_id FROM drivers WHERE user_id = (SELECT id FROM users WHERE username = 'driver1')) AS vehicle_one_id,
            (SELECT vehicle_id FROM drivers WHERE user_id = (SELECT id FROM users WHERE username = 'driver2')) AS vehicle_two_id`,
    );
    const requested = await client.query(
        "SELECT id FROM trips WHERE status = 'REQUESTED' ORDER BY id LIMIT 1",
    );

    return { ...result.rows[0], requested_trip_id: requested.rows[0].id };
}

async function insertTrip(client, {
    driverId = null,
    vehicleId = null,
    status = "REQUESTED",
    start = schedule.start,
    end = schedule.end,
    passengers = 2,
} = {}) {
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
        VALUES ('Assignment Test Pickup', 'Assignment Test Dropoff', $1, $2, $3,
                6.9271, 79.8612, 6.8500, 79.8650, $4, $5, $6, 1, $7)
        RETURNING id`,
        [passengers, start, end, driverId, vehicleId, status, ids.dispatcher_one_id],
    );

    return result.rows[0].id;
}

async function getTripState(client, tripId) {
    const result = await client.query(
        `SELECT id, driver_id, vehicle_id, status, version
         FROM trips WHERE id = $1`,
        [tripId],
    );
    return result.rows[0];
}

async function assign(tripId, driverId, version, token = dispatcherOneToken) {
    return request(app)
        .post(`/api/trips/${tripId}/assign`)
        .set("Authorization", `Bearer ${token}`)
        .send({ driverId, version });
}

before(async () => {
    const result = await appPool.query("SELECT current_database() AS database_name");
    assert.equal(result.rows[0].database_name, TEST_DATABASE_NAME);
});

beforeEach(async () => {
    testDatabase = await setupCommittedTestDatabase();
    ids = await loadIds(testDatabase.client);
    dispatcherOneToken = await login("dispatcher1");
    dispatcherTwoToken = await login("dispatcher2");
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

test("ASSIGN-01 performs an initial assignment with the designated vehicle", async () => {
    const response = await request(app)
        .post(`/api/trips/${ids.requested_trip_id}/assign`)
        .set("Authorization", `Bearer ${dispatcherOneToken}`)
        .send({
            driverId: ids.driver_one_id,
            version: 1,
            vehicleId: ids.vehicle_two_id,
            actorId: 999999,
            role: "DRIVER",
        });

    assert.equal(response.status, 200);
    assert.equal(response.body.data.trip.driverId, ids.driver_one_id);
    assert.equal(response.body.data.trip.vehicleId, ids.vehicle_one_id);
    assert.equal(response.body.data.trip.status, "ASSIGNED");
    assert.equal(response.body.data.trip.version, 2);

    const state = await getTripState(testDatabase.client, ids.requested_trip_id);
    const history = await testDatabase.client.query(
        `SELECT old_driver_id, new_driver_id, old_vehicle_id, new_vehicle_id, action, actor_id, created_at
         FROM assignment_history WHERE trip_id = $1`,
        [ids.requested_trip_id],
    );
    const activity = await testDatabase.client.query(
        `SELECT event_type, from_status, to_status, actor_id, created_at
         FROM trip_activity WHERE trip_id = $1 AND event_type = 'ASSIGNED'`,
        [ids.requested_trip_id],
    );

    assert.deepEqual(state, {
        id: ids.requested_trip_id,
        driver_id: ids.driver_one_id,
        vehicle_id: ids.vehicle_one_id,
        status: "ASSIGNED",
        version: 2,
    });
    assert.equal(history.rowCount, 1);
    assert.equal(history.rows[0].old_driver_id, null);
    assert.equal(history.rows[0].new_driver_id, ids.driver_one_id);
    assert.equal(history.rows[0].old_vehicle_id, null);
    assert.equal(history.rows[0].new_vehicle_id, ids.vehicle_one_id);
    assert.equal(history.rows[0].action, "ASSIGNED");
    assert.equal(history.rows[0].actor_id, ids.dispatcher_one_id);
    assert.ok(history.rows[0].created_at);
    assert.equal(activity.rowCount, 1);
    assert.equal(activity.rows[0].actor_id, ids.dispatcher_one_id);
    assert.equal(activity.rows[0].from_status, "REQUESTED");
    assert.equal(activity.rows[0].to_status, "ASSIGNED");
    assert.ok(activity.rows[0].created_at);
});

test("ASSIGN-02 rejects insufficient capacity, unavailable driver, and unavailable vehicle", async () => {
    const capacityTrip = await insertTrip(testDatabase.client, { passengers: 3 });
    const capacityResponse = await assign(capacityTrip, ids.driver_one_id, 1);
    assert.equal(capacityResponse.status, 409);
    assert.ok(capacityResponse.body.details.reasons.some((reason) => reason.code === "INSUFFICIENT_CAPACITY"));

    await testDatabase.client.query("UPDATE drivers SET is_available = false WHERE id = $1", [ids.driver_one_id]);
    const unavailableDriverTrip = await insertTrip(testDatabase.client);
    const driverResponse = await assign(unavailableDriverTrip, ids.driver_one_id, 1);
    assert.equal(driverResponse.status, 409);
    assert.ok(driverResponse.body.details.reasons.some((reason) => reason.code === "DRIVER_UNAVAILABLE"));

    await testDatabase.client.query("UPDATE vehicles SET is_available = false WHERE id = $1", [ids.vehicle_two_id]);
    const unavailableVehicleTrip = await insertTrip(testDatabase.client);
    const vehicleResponse = await assign(unavailableVehicleTrip, ids.driver_two_id, 1);
    assert.equal(vehicleResponse.status, 409);
    assert.ok(vehicleResponse.body.details.reasons.some((reason) => reason.code === "VEHICLE_UNAVAILABLE"));
});

test("ASSIGN-03 rejects overlapping bookings and accepts back-to-back bookings", async () => {
    await insertTrip(testDatabase.client, {
        driverId: ids.driver_one_id,
        vehicleId: ids.vehicle_one_id,
        status: "ASSIGNED",
    });
    const overlapping = await insertTrip(testDatabase.client, {
        start: "2026-12-18T10:30:00+05:30",
        end: "2026-12-18T11:30:00+05:30",
    });
    const overlappingResponse = await assign(overlapping, ids.driver_one_id, 1);
    assert.equal(overlappingResponse.status, 409);
    assert.ok(overlappingResponse.body.details.reasons.some((reason) => reason.code === "DRIVER_BOOKED"));

    const backToBack = await insertTrip(testDatabase.client, {
        start: schedule.end,
        end: "2026-12-18T12:00:00+05:30",
    });
    const backToBackResponse = await assign(backToBack, ids.driver_one_id, 1);
    assert.equal(backToBackResponse.status, 200);
});

test("ASSIGN-04 reassigns atomically and releases the old reservation", async () => {
    const tripId = await insertTrip(testDatabase.client);
    const initial = await assign(tripId, ids.driver_one_id, 1);
    assert.equal(initial.status, 200);

    const reassigned = await assign(tripId, ids.driver_two_id, 2);
    assert.equal(reassigned.status, 200);
    assert.equal(reassigned.body.data.trip.driverId, ids.driver_two_id);
    assert.equal(reassigned.body.data.trip.vehicleId, ids.vehicle_two_id);
    assert.equal(reassigned.body.data.trip.version, 3);

    const oldSlot = await request(app)
        .get("/api/drivers")
        .query({ start: schedule.start, end: schedule.end, passengers: 2 })
        .set("Authorization", `Bearer ${dispatcherOneToken}`);
    const driverOne = oldSlot.body.data.drivers.find((driver) => driver.driverId === ids.driver_one_id);
    assert.equal(driverOne.eligible, true);

    const history = await testDatabase.client.query(
        `SELECT old_driver_id, new_driver_id, old_vehicle_id, new_vehicle_id, action
         FROM assignment_history WHERE trip_id = $1 ORDER BY id`,
        [tripId],
    );
    assert.equal(history.rowCount, 2);
    assert.equal(history.rows[1].old_driver_id, ids.driver_one_id);
    assert.equal(history.rows[1].new_driver_id, ids.driver_two_id);
    assert.equal(history.rows[1].old_vehicle_id, ids.vehicle_one_id);
    assert.equal(history.rows[1].new_vehicle_id, ids.vehicle_two_id);
    assert.equal(history.rows[1].action, "REASSIGNED");

    const activity = await testDatabase.client.query(
        `SELECT event_type, from_status, to_status, actor_id, details
         FROM trip_activity WHERE trip_id = $1 AND event_type = 'REASSIGNED'`,
        [tripId],
    );
    assert.equal(activity.rowCount, 1);
    assert.equal(activity.rows[0].from_status, "ASSIGNED");
    assert.equal(activity.rows[0].to_status, "ASSIGNED");
    assert.equal(activity.rows[0].actor_id, ids.dispatcher_one_id);
    assert.equal(activity.rows[0].details.oldDriverId, ids.driver_one_id);
    assert.equal(activity.rows[0].details.newDriverId, ids.driver_two_id);
});

test("ASSIGN-05 preserves the original reservation when reassignment is rejected", async () => {
    const tripId = await insertTrip(testDatabase.client);
    assert.equal((await assign(tripId, ids.driver_one_id, 1)).status, 200);
    await testDatabase.client.query("UPDATE drivers SET is_available = false WHERE id = $1", [ids.driver_two_id]);

    const response = await assign(tripId, ids.driver_two_id, 2);
    assert.equal(response.status, 409);
    assert.ok(response.body.details.reasons.some((reason) => reason.code === "DRIVER_UNAVAILABLE"));

    const state = await getTripState(testDatabase.client, tripId);
    const history = await testDatabase.client.query(
        "SELECT count(*)::int AS count FROM assignment_history WHERE trip_id = $1",
        [tripId],
    );
    assert.equal(state.driver_id, ids.driver_one_id);
    assert.equal(state.vehicle_id, ids.vehicle_one_id);
    assert.equal(state.status, "ASSIGNED");
    assert.equal(state.version, 2);
    assert.equal(history.rows[0].count, 1);
});

test("ASSIGN-06 rejects stale versions and same-driver reassignment", async () => {
    const tripId = await insertTrip(testDatabase.client);
    assert.equal((await assign(tripId, ids.driver_one_id, 1)).status, 200);

    const stale = await assign(tripId, ids.driver_two_id, 1);
    assert.equal(stale.status, 409);
    assert.equal(stale.body.details.currentVersion, 2);

    const sameDriver = await assign(tripId, ids.driver_one_id, 2);
    assert.equal(sameDriver.status, 409);
    assert.match(sameDriver.body.message, /already assigned/i);
});

test("ASSIGN-07 rejects assignment after a trip starts, completes, or is cancelled", async () => {
    for (const status of ["IN_PROGRESS", "COMPLETED", "CANCELLED"]) {
        const tripId = await insertTrip(testDatabase.client, {
            driverId: ids.driver_one_id,
            vehicleId: ids.vehicle_one_id,
            status,
        });
        const response = await assign(tripId, ids.driver_two_id, 1);
        assert.equal(response.status, 409);
        assert.equal(response.body.details.currentStatus, status);
    }
});

test("ASSIGN-08 rejects invalid IDs and request bodies", async () => {
    const cases = [
        ["0", { driverId: ids.driver_one_id, version: 1 }],
        ["not-an-id", { driverId: ids.driver_one_id, version: 1 }],
        [String(ids.requested_trip_id), {}],
        [String(ids.requested_trip_id), { driverId: 0, version: 1 }],
        [String(ids.requested_trip_id), { driverId: ids.driver_one_id, version: 0 }],
        [String(ids.requested_trip_id), { driverId: 1.5, version: 1 }],
    ];

    for (const [tripId, body] of cases) {
        const response = await request(app)
            .post(`/api/trips/${tripId}/assign`)
            .set("Authorization", `Bearer ${dispatcherOneToken}`)
            .send(body);
        assert.equal(response.status, 400);
    }
});

test("ASSIGN-09 rejects nonexistent drivers and unauthenticated or driver callers", async () => {
    const missingDriver = await assign(ids.requested_trip_id, 999999, 1);
    assert.equal(missingDriver.status, 404);

    const unauthenticated = await request(app)
        .post(`/api/trips/${ids.requested_trip_id}/assign`)
        .send({ driverId: ids.driver_one_id, version: 1 });
    const forbidden = await assign(ids.requested_trip_id, ids.driver_one_id, 1, driverToken);
    assert.equal(unauthenticated.status, 401);
    assert.equal(forbidden.status, 403);
});

test("ASSIGN-10 rolls back the trip update when activity auditing fails", async () => {
    const tripId = await insertTrip(testDatabase.client);
    const originalInsertActivity = assignmentRepository.insertAssignmentActivity;
    const originalConsoleError = console.error;
    assignmentRepository.insertAssignmentActivity = async () => {
        throw new Error("forced assignment activity failure");
    };
    console.error = () => {};

    try {
        const response = await assign(tripId, ids.driver_one_id, 1);
        assert.equal(response.status, 500);
    } finally {
        assignmentRepository.insertAssignmentActivity = originalInsertActivity;
        console.error = originalConsoleError;
    }

    const state = await getTripState(testDatabase.client, tripId);
    const history = await testDatabase.client.query(
        "SELECT count(*)::int AS count FROM assignment_history WHERE trip_id = $1",
        [tripId],
    );
    assert.equal(state.driver_id, null);
    assert.equal(state.vehicle_id, null);
    assert.equal(state.status, "REQUESTED");
    assert.equal(state.version, 1);
    assert.equal(history.rows[0].count, 0);
});

test("ASSIGN-11 concurrent assignments to the same driver allow exactly one reservation", async () => {
    const firstTrip = await insertTrip(testDatabase.client, { start: "2026-12-20T10:00:00+05:30", end: "2026-12-20T11:00:00+05:30" });
    const secondTrip = await insertTrip(testDatabase.client, { start: "2026-12-20T10:30:00+05:30", end: "2026-12-20T11:30:00+05:30" });

    const [first, second] = await Promise.all([
        assign(firstTrip, ids.driver_one_id, 1, dispatcherOneToken),
        assign(secondTrip, ids.driver_one_id, 1, dispatcherTwoToken),
    ]);
    const statuses = [first.status, second.status].sort();

    assert.deepEqual(statuses, [200, 409]);
    const states = await testDatabase.client.query(
        `SELECT status, version, driver_id FROM trips
         WHERE id IN ($1, $2) ORDER BY id`,
        [firstTrip, secondTrip],
    );
    assert.equal(states.rows.filter((row) => row.status === "ASSIGNED").length, 1);
    assert.equal(states.rows.filter((row) => row.status === "REQUESTED").length, 1);
    assert.equal(states.rows.find((row) => row.status === "ASSIGNED").version, 2);
    assert.equal(states.rows.find((row) => row.status === "ASSIGNED").driver_id, ids.driver_one_id);
});

test("ASSIGN-12 concurrent updates to one trip reject the stale version", async () => {
    const tripId = await insertTrip(testDatabase.client);
    const [first, second] = await Promise.all([
        assign(tripId, ids.driver_one_id, 1, dispatcherOneToken),
        assign(tripId, ids.driver_two_id, 1, dispatcherTwoToken),
    ]);
    const statuses = [first.status, second.status].sort();

    assert.deepEqual(statuses, [200, 409]);
    const state = await getTripState(testDatabase.client, tripId);
    const history = await testDatabase.client.query(
        "SELECT count(*)::int AS count FROM assignment_history WHERE trip_id = $1",
        [tripId],
    );
    assert.equal(state.version, 2);
    assert.equal(history.rows[0].count, 1);
});
