process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-only-ridedispatch-secret-0123456789";
process.env.JWT_EXPIRES_IN = "1h";

const assert = require("node:assert/strict");
const { after, afterEach, before, beforeEach, test } = require("node:test");
const request = require("supertest");

const app = require("../src/app");
const appPool = require("../src/config/database");
const assignmentRepository = require("../src/repositories/assignment.repository");
const transitionRepository = require("../src/repositories/transition.repository");
const {
    TEST_DATABASE_NAME,
    setupCommittedTestDatabase,
} = require("../database-tests/helpers/database");

let testDatabase;
let dispatcherOneToken;
let dispatcherTwoToken;
let driverOneToken;
let driverTwoToken;
let ids;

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
            (SELECT id FROM users WHERE username = 'driver1') AS driver_one_user_id,
            (SELECT id FROM users WHERE username = 'driver2') AS driver_two_user_id,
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
    version = 1,
    start = "2026-12-18T10:00:00+05:30",
    end = "2026-12-18T11:00:00+05:30",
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
        VALUES ('Workflow Test Pickup', 'Workflow Test Dropoff', 2, $1, $2,
                6.9271, 79.8612, 6.8500, 79.8650, $3, $4, $5, $6, $7)
        RETURNING id`,
        [start, end, driverId, vehicleId, status, version, ids.dispatcher_one_id],
    );

    return result.rows[0].id;
}

async function getTripState(client, tripId) {
    const result = await client.query(
        `SELECT id, driver_id, vehicle_id, status, version,
                started_at, completed_at, cancelled_at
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

async function transition(tripId, status, version, token) {
    return request(app)
        .post(`/api/trips/${tripId}/transition`)
        .set("Authorization", `Bearer ${token}`)
        .send({ status, version });
}

async function activity(tripId, token) {
    return request(app)
        .get(`/api/trips/${tripId}/activity`)
        .set("Authorization", `Bearer ${token}`);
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
    driverOneToken = await login("driver1");
    driverTwoToken = await login("driver2");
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

test("WORKFLOW-01 dispatcher cancels a requested trip", async () => {
    const response = await transition(ids.requested_trip_id, "CANCELLED", 1, dispatcherOneToken);

    assert.equal(response.status, 200);
    assert.equal(response.body.data.trip.status, "CANCELLED");
    assert.equal(response.body.data.trip.version, 2);
    assert.ok(response.body.data.trip.cancelledAt);

    const state = await getTripState(testDatabase.client, ids.requested_trip_id);
    const history = await testDatabase.client.query(
        "SELECT count(*)::int AS count FROM assignment_history WHERE trip_id = $1",
        [ids.requested_trip_id],
    );
    assert.equal(state.status, "CANCELLED");
    assert.equal(state.version, 2);
    assert.equal(history.rows[0].count, 0);
});

test("WORKFLOW-02 dispatcher cancels an assigned trip and releases its slot", async () => {
    const tripId = await insertTrip(testDatabase.client, {
        driverId: ids.driver_one_id,
        vehicleId: ids.vehicle_one_id,
        status: "ASSIGNED",
    });
    const response = await transition(tripId, "CANCELLED", 1, dispatcherOneToken);

    assert.equal(response.status, 200);
    const state = await getTripState(testDatabase.client, tripId);
    assert.equal(state.driver_id, ids.driver_one_id);
    assert.equal(state.vehicle_id, ids.vehicle_one_id);
    assert.equal(state.status, "CANCELLED");
    assert.equal(state.version, 2);
    assert.equal(state.cancelled_at instanceof Date, true);

    const history = await testDatabase.client.query(
        `SELECT old_driver_id, new_driver_id, old_vehicle_id, new_vehicle_id, action, actor_id
         FROM assignment_history WHERE trip_id = $1`,
        [tripId],
    );
    assert.deepEqual(history.rows[0], {
        old_driver_id: ids.driver_one_id,
        new_driver_id: null,
        old_vehicle_id: ids.vehicle_one_id,
        new_vehicle_id: null,
        action: "RELEASED",
        actor_id: ids.dispatcher_one_id,
    });

    const availability = await request(app)
        .get("/api/drivers")
        .query({ start: "2026-12-18T10:00:00+05:30", end: "2026-12-18T11:00:00+05:30", passengers: 2 })
        .set("Authorization", `Bearer ${dispatcherOneToken}`);
    const driverOne = availability.body.data.drivers.find((driver) => driver.driverId === ids.driver_one_id);
    assert.equal(availability.status, 200);
    assert.equal(driverOne.eligible, true);

    const flags = await testDatabase.client.query(
        `SELECT d.is_available AS driver_available, v.is_available AS vehicle_available
         FROM drivers d JOIN vehicles v ON v.id = d.vehicle_id WHERE d.id = $1`,
        [ids.driver_one_id],
    );
    assert.equal(flags.rows[0].driver_available, true);
    assert.equal(flags.rows[0].vehicle_available, true);

    const driverTrips = await request(app)
        .get("/api/trips")
        .set("Authorization", `Bearer ${driverOneToken}`);
    assert.equal(driverTrips.status, 200);
    assert.equal(driverTrips.body.data.trips.some((trip) => trip.id === tripId && trip.status === "CANCELLED"), true);

    const driverDetails = await request(app)
        .get(`/api/trips/${tripId}`)
        .set("Authorization", `Bearer ${driverOneToken}`);
    assert.equal(driverDetails.status, 200);
    assert.equal(driverDetails.body.data.trip.driverId, ids.driver_one_id);
    assert.equal(driverDetails.body.data.trip.vehicleId, ids.vehicle_one_id);

    const driverActivity = await activity(tripId, driverOneToken);
    assert.equal(driverActivity.status, 200);
    assert.equal(driverActivity.body.data.activities.at(-1).eventType, "CANCELLED");
    assert.equal(driverActivity.body.data.activities.at(-1).details.oldDriverId, ids.driver_one_id);
    assert.equal((await activity(tripId, driverTwoToken)).status, 404);
});

test("WORKFLOW-02b cancelled unassigned trips remain hidden from every driver", async () => {
    const tripId = await insertTrip(testDatabase.client, { status: "CANCELLED" });
    const driverOneTrips = await request(app)
        .get("/api/trips")
        .set("Authorization", `Bearer ${driverOneToken}`);
    const driverTwoTrips = await request(app)
        .get("/api/trips")
        .set("Authorization", `Bearer ${driverTwoToken}`);

    assert.equal(driverOneTrips.body.data.trips.some((trip) => trip.id === tripId), false);
    assert.equal(driverTwoTrips.body.data.trips.some((trip) => trip.id === tripId), false);
    assert.equal((await request(app).get(`/api/trips/${tripId}`).set("Authorization", `Bearer ${driverOneToken}`)).status, 404);
});

test("WORKFLOW-03 assigned driver starts and completes a trip", async () => {
    const tripId = await insertTrip(testDatabase.client);
    assert.equal((await assign(tripId, ids.driver_one_id, 1)).status, 200);

    const started = await transition(tripId, "IN_PROGRESS", 2, driverOneToken);
    assert.equal(started.status, 200);
    assert.equal(started.body.data.trip.status, "IN_PROGRESS");
    assert.equal(started.body.data.trip.version, 3);
    assert.ok(started.body.data.trip.startedAt);

    const completed = await transition(tripId, "COMPLETED", 3, driverOneToken);
    assert.equal(completed.status, 200);
    assert.equal(completed.body.data.trip.status, "COMPLETED");
    assert.equal(completed.body.data.trip.version, 4);
    assert.ok(completed.body.data.trip.completedAt);

    const events = await testDatabase.client.query(
        `SELECT event_type, from_status, to_status, actor_id
         FROM trip_activity WHERE trip_id = $1 ORDER BY id`,
        [tripId],
    );
    assert.deepEqual(events.rows.slice(-2), [
        { event_type: "STARTED", from_status: "ASSIGNED", to_status: "IN_PROGRESS", actor_id: ids.driver_one_user_id },
        { event_type: "COMPLETED", from_status: "IN_PROGRESS", to_status: "COMPLETED", actor_id: ids.driver_one_user_id },
    ]);
});

test("WORKFLOW-04 enforces lifecycle roles and driver ownership", async () => {
    const tripId = await insertTrip(testDatabase.client);
    assert.equal((await assign(tripId, ids.driver_one_id, 1)).status, 200);

    assert.equal((await transition(tripId, "IN_PROGRESS", 2, dispatcherOneToken)).status, 403);
    assert.equal((await transition(tripId, "CANCELLED", 2, driverOneToken)).status, 403);
    assert.equal((await transition(tripId, "IN_PROGRESS", 2, driverTwoToken)).status, 404);
    assert.equal((await transition(tripId, "IN_PROGRESS", 2, driverOneToken)).status, 200);
    assert.equal((await transition(tripId, "COMPLETED", 3, dispatcherOneToken)).status, 403);
    assert.equal((await transition(tripId, "COMPLETED", 3, driverTwoToken)).status, 404);
});

test("WORKFLOW-05 rejects invalid lifecycle transitions and terminal mutations", async () => {
    const requested = await insertTrip(testDatabase.client);
    assert.equal((await transition(requested, "IN_PROGRESS", 1, driverOneToken)).status, 404);
    assert.equal((await transition(requested, "COMPLETED", 1, driverOneToken)).status, 404);

    const assigned = await insertTrip(testDatabase.client, {
        driverId: ids.driver_one_id,
        vehicleId: ids.vehicle_one_id,
        status: "ASSIGNED",
    });
    assert.equal((await transition(assigned, "COMPLETED", 1, driverOneToken)).status, 409);

    const inProgress = await insertTrip(testDatabase.client, {
        driverId: ids.driver_one_id,
        vehicleId: ids.vehicle_one_id,
        status: "IN_PROGRESS",
        start: "2026-12-18T12:00:00+05:30",
        end: "2026-12-18T13:00:00+05:30",
    });
    assert.equal((await transition(inProgress, "CANCELLED", 1, dispatcherOneToken)).status, 409);

    for (const status of ["COMPLETED", "CANCELLED"]) {
        const terminal = await insertTrip(testDatabase.client, {
            driverId: status === "COMPLETED" ? ids.driver_one_id : null,
            vehicleId: status === "COMPLETED" ? ids.vehicle_one_id : null,
            status,
            start: status === "COMPLETED"
                ? "2026-12-18T14:00:00+05:30"
                : "2026-12-18T15:00:00+05:30",
            end: status === "COMPLETED"
                ? "2026-12-18T15:00:00+05:30"
                : "2026-12-18T16:00:00+05:30",
        });
        assert.equal((await transition(terminal, "CANCELLED", 1, dispatcherOneToken)).status, 409);
    }
});

test("WORKFLOW-06 rejects stale transitions without changing persisted state", async () => {
    const tripId = await insertTrip(testDatabase.client);
    const before = await getTripState(testDatabase.client, tripId);
    const response = await transition(tripId, "CANCELLED", 2, dispatcherOneToken);
    const afterState = await getTripState(testDatabase.client, tripId);

    assert.equal(response.status, 409);
    assert.equal(response.body.details.currentVersion, 1);
    assert.deepEqual(afterState, before);
});

test("WORKFLOW-07 rolls back transition and release history when activity insertion fails", async () => {
    const tripId = await insertTrip(testDatabase.client, {
        driverId: ids.driver_one_id,
        vehicleId: ids.vehicle_one_id,
        status: "ASSIGNED",
    });
    const originalInsertActivity = transitionRepository.insertTransitionActivity;
    const originalConsoleError = console.error;
    transitionRepository.insertTransitionActivity = async () => {
        throw new Error("forced transition activity failure");
    };
    console.error = () => {};

    try {
        const response = await transition(tripId, "CANCELLED", 1, dispatcherOneToken);
        assert.equal(response.status, 500);
    } finally {
        transitionRepository.insertTransitionActivity = originalInsertActivity;
        console.error = originalConsoleError;
    }

    const state = await getTripState(testDatabase.client, tripId);
    const history = await testDatabase.client.query(
        "SELECT count(*)::int AS count FROM assignment_history WHERE trip_id = $1",
        [tripId],
    );
    assert.equal(state.status, "ASSIGNED");
    assert.equal(state.driver_id, ids.driver_one_id);
    assert.equal(state.version, 1);
    assert.equal(history.rows[0].count, 0);
});

test("WORKFLOW-08 returns a safe chronological activity timeline", async () => {
    const tripId = ids.requested_trip_id;
    assert.equal((await assign(tripId, ids.driver_one_id, 1)).status, 200);
    assert.equal((await transition(tripId, "IN_PROGRESS", 2, driverOneToken)).status, 200);

    const dispatcherResponse = await activity(tripId, dispatcherOneToken);
    const driverResponse = await activity(tripId, driverOneToken);
    const otherDriverResponse = await activity(tripId, driverTwoToken);

    assert.equal(dispatcherResponse.status, 200);
    assert.equal(driverResponse.status, 200);
    assert.equal(otherDriverResponse.status, 404);
    assert.deepEqual(dispatcherResponse.body.data.activities.map((event) => event.eventType), [
        "CREATED",
        "ASSIGNED",
        "STARTED",
    ]);
    assert.equal(dispatcherResponse.body.data.activities[1].actor.role, "DISPATCHER");
    assert.equal(dispatcherResponse.body.data.activities[2].actor.role, "DRIVER");
    assert.equal(Object.prototype.hasOwnProperty.call(dispatcherResponse.body.data.activities[0], "passwordHash"), false);
    assert.equal(dispatcherResponse.body.data.activities[1].details.newDriverId, ids.driver_one_id);
});

test("WORKFLOW-09 requires authentication and validates transition/activity IDs", async () => {
    const missingTransition = await request(app)
        .post(`/api/trips/${ids.requested_trip_id}/transition`)
        .send({ status: "CANCELLED", version: 1 });
    const missingActivity = await request(app)
        .get(`/api/trips/${ids.requested_trip_id}/activity`);
    const invalidTransition = await transition(0, "CANCELLED", 1, dispatcherOneToken);
    const invalidActivity = await activity("not-an-id", dispatcherOneToken);

    assert.equal(missingTransition.status, 401);
    assert.equal(missingActivity.status, 401);
    assert.equal(invalidTransition.status, 400);
    assert.equal(invalidActivity.status, 400);
});

test("WORKFLOW-10 concurrent cancellation and start cannot both succeed", async () => {
    const tripId = await insertTrip(testDatabase.client, {
        driverId: ids.driver_one_id,
        vehicleId: ids.vehicle_one_id,
        status: "ASSIGNED",
    });
    const [cancel, start] = await Promise.all([
        transition(tripId, "CANCELLED", 1, dispatcherOneToken),
        transition(tripId, "IN_PROGRESS", 1, driverOneToken),
    ]);
    const statuses = [cancel.status, start.status].sort();

    assert.equal(statuses.filter((status) => status === 200).length, 1);
    assert.equal(statuses.some((status) => [404, 409].includes(status)), true);
    const state = await getTripState(testDatabase.client, tripId);
    assert.equal(["CANCELLED", "IN_PROGRESS"].includes(state.status), true);
    assert.equal(state.version, 2);
    if (state.status === "CANCELLED") {
        assert.equal(state.driver_id, ids.driver_one_id);
        assert.equal(state.vehicle_id, ids.vehicle_one_id);
    } else {
        assert.equal(state.driver_id, ids.driver_one_id);
    }
});

test("WORKFLOW-11 concurrent reassignment and start preserve one consistent owner", async () => {
    const tripId = await insertTrip(testDatabase.client, {
        driverId: ids.driver_one_id,
        vehicleId: ids.vehicle_one_id,
        status: "ASSIGNED",
    });
    const [reassign, start] = await Promise.all([
        assign(tripId, ids.driver_two_id, 1, dispatcherOneToken),
        transition(tripId, "IN_PROGRESS", 1, driverOneToken),
    ]);
    const statuses = [reassign.status, start.status].sort();

    assert.equal(statuses.filter((status) => status === 200).length, 1);
    assert.equal(statuses.some((status) => [404, 409].includes(status)), true);
    const state = await getTripState(testDatabase.client, tripId);
    assert.equal(state.version, 2);
    if (state.status === "ASSIGNED") {
        assert.equal(state.driver_id, ids.driver_two_id);
        assert.equal(state.vehicle_id, ids.vehicle_two_id);
    } else {
        assert.equal(state.status, "IN_PROGRESS");
        assert.equal(state.driver_id, ids.driver_one_id);
        assert.equal(state.vehicle_id, ids.vehicle_one_id);
    }
});
