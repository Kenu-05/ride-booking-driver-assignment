const assert = require("node:assert/strict");
const { test } = require("node:test");

const { seedDemoData } = require("../src/scripts/seed");
const {
    TEST_DEMO_DATE,
    withTestDatabase,
} = require("./helpers/database");

const CHECK_VIOLATION = "23514";
const FOREIGN_KEY_VIOLATION = "23503";
const EXCLUSION_VIOLATION = "23P01";
const SERVICE_OFFSET = "+05:30";

function timestampAt(time) {
    return `${TEST_DEMO_DATE}T${time}${SERVICE_OFFSET}`;
}

async function getFixture(client) {
    const dispatcher = await client.query(
        "SELECT id FROM users WHERE username = $1",
        ["dispatcher1"],
    );
    const driverOne = await client.query(
        `SELECT d.id, d.vehicle_id
         FROM drivers AS d
         JOIN users AS u ON u.id = d.user_id
         WHERE u.username = $1`,
        ["driver1"],
    );
    const driverTwo = await client.query(
        `SELECT d.id, d.vehicle_id
         FROM drivers AS d
         JOIN users AS u ON u.id = d.user_id
         WHERE u.username = $1`,
        ["driver2"],
    );

    assert.equal(dispatcher.rowCount, 1);
    assert.equal(driverOne.rowCount, 1);
    assert.equal(driverTwo.rowCount, 1);

    return {
        dispatcherId: dispatcher.rows[0].id,
        driverOneId: driverOne.rows[0].id,
        vehicleOneId: driverOne.rows[0].vehicle_id,
        driverTwoId: driverTwo.rows[0].id,
        vehicleTwoId: driverTwo.rows[0].vehicle_id,
    };
}

async function insertTrip(client, fixture, overrides = {}) {
    const trip = {
        pickup: "Integration Test Pickup",
        dropoff: "Integration Test Dropoff",
        passengerCount: 2,
        scheduledStart: timestampAt("10:00:00"),
        estimatedEnd: timestampAt("11:00:00"),
        pickupLatitude: 6.9271,
        pickupLongitude: 79.8612,
        dropoffLatitude: 6.8500,
        dropoffLongitude: 79.8650,
        driverId: null,
        vehicleId: null,
        status: "REQUESTED",
        version: 1,
        createdBy: fixture.dispatcherId,
        ...overrides,
    };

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
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
        RETURNING id`,
        [
            trip.pickup,
            trip.dropoff,
            trip.passengerCount,
            trip.scheduledStart,
            trip.estimatedEnd,
            trip.pickupLatitude,
            trip.pickupLongitude,
            trip.dropoffLatitude,
            trip.dropoffLongitude,
            trip.driverId,
            trip.vehicleId,
            trip.status,
            trip.version,
            trip.createdBy,
        ],
    );

    return result.rows[0].id;
}

async function expectPostgresError(client, operation, expectedCode) {
    await client.query("SAVEPOINT expected_constraint_failure");
    try {
        await assert.rejects(operation, (error) => {
            assert.equal(error.code, expectedCode);
            return true;
        });
    } finally {
        await client.query("ROLLBACK TO SAVEPOINT expected_constraint_failure");
        await client.query("RELEASE SAVEPOINT expected_constraint_failure");
    }
}

async function withFixture(callback) {
    return withTestDatabase(async ({ client }) => callback(client, await getFixture(client)));
}

test("DB-01 rejects zero and negative passenger counts", async () => {
    await withFixture(async (client, fixture) => {
        for (const passengerCount of [0, -1]) {
            await expectPostgresError(
                client,
                () => insertTrip(client, fixture, { passengerCount }),
                CHECK_VIOLATION,
            );
        }
    });
});

test("DB-02 rejects nonpositive vehicle capacity", async () => {
    await withFixture(async (client) => {
        for (const capacity of [0, -1]) {
            await expectPostgresError(
                client,
                () => client.query(
                    `INSERT INTO vehicles (registration_number, vehicle_type, capacity)
                     VALUES ($1, $2, $3)`,
                    [`INVALID-CAP-${capacity}`, "TEST", capacity],
                ),
                CHECK_VIOLATION,
            );
        }
    });
});

test("DB-03 rejects invalid scheduled time intervals", async () => {
    await withFixture(async (client, fixture) => {
        for (const interval of [
            { scheduledStart: timestampAt("10:00:00"), estimatedEnd: timestampAt("10:00:00") },
            { scheduledStart: timestampAt("11:00:00"), estimatedEnd: timestampAt("10:00:00") },
        ]) {
            await expectPostgresError(
                client,
                () => insertTrip(client, fixture, interval),
                CHECK_VIOLATION,
            );
        }
    });
});

test("DB-04 rejects invalid trip status", async () => {
    await withFixture(async (client, fixture) => {
        await expectPostgresError(
            client,
            () => insertTrip(client, fixture, { status: "INVALID" }),
            CHECK_VIOLATION,
        );
    });
});

test("DB-05 rejects mismatched driver and vehicle combinations", async () => {
    await withFixture(async (client, fixture) => {
        await expectPostgresError(
            client,
            () => insertTrip(client, fixture, {
                driverId: fixture.driverOneId,
                vehicleId: fixture.vehicleTwoId,
                status: "ASSIGNED",
            }),
            FOREIGN_KEY_VIOLATION,
        );
    });
});

test("DB-06 rejects assigned resources on REQUESTED trips", async () => {
    await withFixture(async (client, fixture) => {
        await expectPostgresError(
            client,
            () => insertTrip(client, fixture, {
                driverId: fixture.driverOneId,
                vehicleId: fixture.vehicleOneId,
            }),
            CHECK_VIOLATION,
        );
    });
});

test("DB-07 rejects overlapping active trips for the same driver", async () => {
    await withFixture(async (client, fixture) => {
        await insertTrip(client, fixture, {
            driverId: fixture.driverOneId,
            vehicleId: fixture.vehicleOneId,
            status: "ASSIGNED",
        });

        await expectPostgresError(
            client,
            () => insertTrip(client, fixture, {
                scheduledStart: timestampAt("10:30:00"),
                estimatedEnd: timestampAt("11:30:00"),
                driverId: fixture.driverOneId,
                vehicleId: fixture.vehicleOneId,
                status: "IN_PROGRESS",
            }),
            EXCLUSION_VIOLATION,
        );
    });
});

test("DB-08 accepts back-to-back active trips with half-open intervals", async () => {
    await withFixture(async (client, fixture) => {
        const firstTripId = await insertTrip(client, fixture, {
            driverId: fixture.driverOneId,
            vehicleId: fixture.vehicleOneId,
            status: "ASSIGNED",
        });
        const secondTripId = await insertTrip(client, fixture, {
            scheduledStart: timestampAt("11:00:00"),
            estimatedEnd: timestampAt("12:00:00"),
            driverId: fixture.driverOneId,
            vehicleId: fixture.vehicleOneId,
            status: "IN_PROGRESS",
        });

        assert.notEqual(firstTripId, secondTripId);
    });
});

test("DB-09 allows a cancelled trip slot to be reused", async () => {
    await withFixture(async (client, fixture) => {
        const cancelledTripId = await insertTrip(client, fixture, {
            driverId: fixture.driverOneId,
            vehicleId: fixture.vehicleOneId,
            status: "ASSIGNED",
        });

        await client.query(
            "UPDATE trips SET status = $1, cancelled_at = now() WHERE id = $2",
            ["CANCELLED", cancelledTripId],
        );

        const replacementTripId = await insertTrip(client, fixture, {
            driverId: fixture.driverOneId,
            vehicleId: fixture.vehicleOneId,
            status: "ASSIGNED",
        });

        assert.notEqual(cancelledTripId, replacementTripId);
    });
});

test("DB-10 rejects invalid version values", async () => {
    await withFixture(async (client, fixture) => {
        for (const version of [0, -1]) {
            await expectPostgresError(
                client,
                () => insertTrip(client, fixture, { version }),
                CHECK_VIOLATION,
            );
        }
    });
});

test("DB-11 repeated seed execution does not create duplicates", async () => {
    await withFixture(async (client) => {
        const before = await client.query(
            `SELECT
                (SELECT count(*)::int FROM users) AS users,
                (SELECT count(*)::int FROM vehicles) AS vehicles,
                (SELECT count(*)::int FROM drivers) AS drivers,
                (SELECT count(*)::int FROM trips) AS trips,
                (SELECT count(*)::int FROM trip_activity) AS activities`,
        );

        await seedDemoData(client, TEST_DEMO_DATE);
        await seedDemoData(client, TEST_DEMO_DATE);

        const after = await client.query(
            `SELECT
                (SELECT count(*)::int FROM users) AS users,
                (SELECT count(*)::int FROM vehicles) AS vehicles,
                (SELECT count(*)::int FROM drivers) AS drivers,
                (SELECT count(*)::int FROM trips) AS trips,
                (SELECT count(*)::int FROM trip_activity) AS activities`,
        );

        assert.deepEqual(after.rows, before.rows);
    });
});

test("DB-12 failed mutations preserve persisted data after rollback", async () => {
    await withFixture(async (client, fixture) => {
        const before = await client.query(
            `SELECT
                (SELECT count(*)::int FROM users) AS users,
                (SELECT count(*)::int FROM trips) AS trips`,
        );

        await expectPostgresError(
            client,
            () => insertTrip(client, fixture, { passengerCount: 0 }),
            CHECK_VIOLATION,
        );

        const after = await client.query(
            `SELECT
                (SELECT count(*)::int FROM users) AS users,
                (SELECT count(*)::int FROM trips) AS trips`,
        );

        assert.deepEqual(after.rows, before.rows);
    });
});
