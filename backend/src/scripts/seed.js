const bcrypt = require("bcrypt");

// Documented demo login password: Demo@12345. Only its bcrypt hash is stored.
const DEMO_PASSWORD = "Demo@12345";
const DEMO_DATE = process.env.DEMO_SEED_DATE || "2026-12-15";
const SERVICE_TIMEZONE = "Asia/Colombo";
const DEMO_SEED_NAME = "ridedispatch-demo-v1";

const dispatchers = [
    { fullName: "Demo Dispatcher One", username: "dispatcher1" },
    { fullName: "Demo Dispatcher Two", username: "dispatcher2" },
];

const vehicles = [
    { registrationNumber: "DEMO-001", vehicleType: "SEDAN", capacity: 2 },
    { registrationNumber: "DEMO-002", vehicleType: "SUV", capacity: 4 },
    { registrationNumber: "DEMO-003", vehicleType: "VAN", capacity: 6 },
];

const drivers = [
    { fullName: "Demo Driver One", username: "driver1", vehicle: "DEMO-001", isAvailable: true },
    { fullName: "Demo Driver Two", username: "driver2", vehicle: "DEMO-002", isAvailable: true },
    { fullName: "Demo Driver Three", username: "driver3", vehicle: "DEMO-003", isAvailable: false },
];

const trips = [
    {
        key: "A",
        pickup: "Colombo Fort Railway Station",
        dropoff: "Bandaranaike International Airport",
        start: "10:00:00",
        end: "11:00:00",
        pickupLatitude: 6.9344,
        pickupLongitude: 79.8500,
        dropoffLatitude: 7.1808,
        dropoffLongitude: 79.8841,
    },
    {
        key: "B",
        pickup: "Bambalapitiya Junction",
        dropoff: "Galle Face Green",
        start: "10:30:00",
        end: "11:30:00",
        pickupLatitude: 6.8887,
        pickupLongitude: 79.8567,
        dropoffLatitude: 6.9271,
        dropoffLongitude: 79.8444,
    },
    {
        key: "C",
        pickup: "Rajagiriya Junction",
        dropoff: "Mount Lavinia Beach",
        start: "11:00:00",
        end: "12:00:00",
        pickupLatitude: 6.9064,
        pickupLongitude: 79.8950,
        dropoffLatitude: 6.8344,
        dropoffLongitude: 79.8630,
    },
];

function validateDemoDate(date) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        throw new Error("DEMO_SEED_DATE must use YYYY-MM-DD format");
    }
}

async function findOrCreateUser(client, user, role, passwordHash) {
    const inserted = await client.query(
        `INSERT INTO users (full_name, username, password_hash, role)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (username) DO NOTHING
         RETURNING id`,
        [user.fullName, user.username, passwordHash, role],
    );

    if (inserted.rowCount > 0) {
        return inserted.rows[0].id;
    }

    const existing = await client.query(
        "SELECT id, role FROM users WHERE username = $1",
        [user.username],
    );

    if (existing.rowCount === 0 || existing.rows[0].role !== role) {
        throw new Error(`Existing user ${user.username} does not match the demo seed role`);
    }

    return existing.rows[0].id;
}

async function findOrCreateVehicle(client, vehicle) {
    const inserted = await client.query(
        `INSERT INTO vehicles (registration_number, vehicle_type, capacity)
         VALUES ($1, $2, $3)
         ON CONFLICT (registration_number) DO NOTHING
         RETURNING id`,
        [vehicle.registrationNumber, vehicle.vehicleType, vehicle.capacity],
    );

    if (inserted.rowCount > 0) {
        return inserted.rows[0].id;
    }

    const existing = await client.query(
        "SELECT id, capacity FROM vehicles WHERE registration_number = $1",
        [vehicle.registrationNumber],
    );

    if (existing.rowCount === 0 || existing.rows[0].capacity !== vehicle.capacity) {
        throw new Error(`Existing vehicle ${vehicle.registrationNumber} does not match the demo seed`);
    }

    return existing.rows[0].id;
}

async function findOrCreateDriver(client, driver, userId, vehicleId) {
    const inserted = await client.query(
        `INSERT INTO drivers (user_id, vehicle_id, is_available)
         VALUES ($1, $2, $3)
         ON CONFLICT (user_id) DO NOTHING
         RETURNING id, vehicle_id`,
        [userId, vehicleId, driver.isAvailable],
    );

    const existing = inserted.rowCount > 0
        ? inserted.rows[0]
        : (await client.query(
            "SELECT id, vehicle_id FROM drivers WHERE user_id = $1",
            [userId],
        )).rows[0];

    if (!existing || existing.vehicle_id !== vehicleId) {
        throw new Error(`Existing driver ${driver.username} is not assigned to ${driver.vehicle}`);
    }

    await client.query(
        "UPDATE drivers SET is_available = $1, updated_at = now() WHERE id = $2",
        [driver.isAvailable, existing.id],
    );

    return existing.id;
}

async function findOrCreateTrip(client, trip, dispatcherId, demonstrationDate) {
    const seedDetails = {
        seed: DEMO_SEED_NAME,
        trip_key: trip.key,
        demonstration_date: demonstrationDate,
        service_timezone: SERVICE_TIMEZONE,
    };
    const detailsJson = JSON.stringify(seedDetails);

    const existing = await client.query(
        `SELECT t.id
         FROM trips AS t
         JOIN trip_activity AS a ON a.trip_id = t.id
         WHERE a.event_type = 'CREATED'
           AND a.details @> $1::jsonb
         LIMIT 1`,
        [detailsJson],
    );

    let tripId;
    if (existing.rowCount > 0) {
        tripId = existing.rows[0].id;
    } else {
        const inserted = await client.query(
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
                status,
                created_by
            )
            VALUES (
                $1,
                $2,
                $3,
                ($4::date + $5::time) AT TIME ZONE $6,
                ($4::date + $7::time) AT TIME ZONE $6,
                $8,
                $9,
                $10,
                $11,
                'REQUESTED',
                $12
            )
            RETURNING id`,
            [
                trip.pickup,
                trip.dropoff,
                2,
                demonstrationDate,
                trip.start,
                SERVICE_TIMEZONE,
                trip.end,
                trip.pickupLatitude,
                trip.pickupLongitude,
                trip.dropoffLatitude,
                trip.dropoffLongitude,
                dispatcherId,
            ],
        );
        tripId = inserted.rows[0].id;
    }

    await client.query(
        `INSERT INTO trip_activity (trip_id, actor_id, event_type, to_status, details)
         SELECT $1, $2, 'CREATED', 'REQUESTED', $3::jsonb
         WHERE NOT EXISTS (
             SELECT 1
             FROM trip_activity
             WHERE trip_id = $1
               AND event_type = 'CREATED'
               AND details @> $3::jsonb
         )`,
        [tripId, dispatcherId, detailsJson],
    );
}

async function seedDemoData(client, demonstrationDate = DEMO_DATE) {
    validateDemoDate(demonstrationDate);
    const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
    const dispatcherIds = {};
    for (const dispatcher of dispatchers) {
        dispatcherIds[dispatcher.username] = await findOrCreateUser(
            client,
            dispatcher,
            "DISPATCHER",
            passwordHash,
        );
    }

    const vehicleIds = {};
    for (const vehicle of vehicles) {
        vehicleIds[vehicle.registrationNumber] = await findOrCreateVehicle(client, vehicle);
    }

    for (const driver of drivers) {
        const userId = await findOrCreateUser(client, driver, "DRIVER", passwordHash);
        await findOrCreateDriver(client, driver, userId, vehicleIds[driver.vehicle]);
    }

    for (const trip of trips) {
        await findOrCreateTrip(client, trip, dispatcherIds.dispatcher1, demonstrationDate);
    }
}

async function runSeed() {
    const pool = require("../config/database");
    let client;

    try {
        client = await pool.connect();
        await client.query("BEGIN");
        await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [DEMO_SEED_NAME]);
        await seedDemoData(client);
        await client.query("COMMIT");
        console.log(`Demo seed completed for ${DEMO_DATE} (${SERVICE_TIMEZONE})`);
    } catch (error) {
        if (client) {
            await client.query("ROLLBACK").catch((rollbackError) => {
                console.error("Failed to roll back demo seed transaction", rollbackError);
            });
        }
        throw error;
    } finally {
        if (client) {
            client.release();
        }
        await pool.end();
    }
}

module.exports = {
    DEMO_DATE,
    DEMO_SEED_NAME,
    SERVICE_TIMEZONE,
    seedDemoData,
    validateDemoDate,
};

if (require.main === module) {
    runSeed().catch((error) => {
        console.error("Demo seed failed", error);
        process.exitCode = 1;
    });
}
