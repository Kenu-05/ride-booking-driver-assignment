const dotenv = require("dotenv");
const { Pool } = require("pg");

dotenv.config();

const { seedDemoData } = require("../../src/scripts/seed");

const TEST_DATABASE_NAME = "ride_dispatch_test";
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);
const TEST_DEMO_DATE = process.env.TEST_DEMO_SEED_DATE || "2026-12-16";
const TEST_LOCK_NAME = "ridedispatch:database-tests";

function getTestConnectionTarget() {
    const connectionString = process.env.TEST_DATABASE_URL;

    if (!connectionString) {
        throw new Error("Database integration tests require TEST_DATABASE_URL");
    }

    let url;
    try {
        url = new URL(connectionString);
    } catch (error) {
        throw new Error("TEST_DATABASE_URL must be a valid PostgreSQL connection URL");
    }

    if (!new Set(["postgres:", "postgresql:"]).has(url.protocol)) {
        throw new Error("TEST_DATABASE_URL must use the PostgreSQL protocol");
    }

    const databaseName = decodeURIComponent(url.pathname.replace(/^\/+/, ""));
    const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();

    if (databaseName !== TEST_DATABASE_NAME) {
        throw new Error(`Database integration tests require database ${TEST_DATABASE_NAME}`);
    }

    if (!LOCAL_HOSTS.has(host)) {
        throw new Error("Database integration tests allow local hosts only");
    }

    return { databaseName, host };
}

async function verifyConnectedTestDatabase(client, target) {
    const result = await client.query(
        `SELECT
            current_database() AS database_name,
            inet_server_addr()::text AS server_address`,
    );
    const connected = result.rows[0];
    const connectedHost = (connected.server_address || "")
        .split("/")[0]
        .replace(/^\[|\]$/g, "")
        .toLowerCase();

    if (connected.database_name !== TEST_DATABASE_NAME || connected.database_name !== target.databaseName) {
        throw new Error(`Connected database must be ${TEST_DATABASE_NAME}`);
    }

    if (!LOCAL_HOSTS.has(connectedHost)) {
        throw new Error("Connected PostgreSQL server must be local");
    }
}

function createTestPool(target) {
    const pool = new Pool({
        connectionString: process.env.TEST_DATABASE_URL,
        connectionTimeoutMillis: 5000,
    });

    pool.on("error", (error) => {
        console.error("Unexpected test PostgreSQL pool error", error);
    });

    return pool;
}

async function truncateApplicationTables(client) {
    await client.query(
        `TRUNCATE TABLE
            trip_activity,
            assignment_history,
            trips,
            drivers,
            vehicles,
            users
         RESTART IDENTITY`,
    );
}

async function openTestDatabase() {
    const target = getTestConnectionTarget();
    const pool = createTestPool(target);
    let client;

    try {
        client = await pool.connect();
        await verifyConnectedTestDatabase(client, target);
        return { client, pool, target };
    } catch (error) {
        if (client) {
            client.release();
        }
        await pool.end();
        throw error;
    }
}

async function withTestDatabase(callback, { seed = true, demonstrationDate = TEST_DEMO_DATE } = {}) {
    const { client, pool, target } = await openTestDatabase();
    let transactionStarted = false;

    try {
        await client.query("BEGIN");
        transactionStarted = true;
        await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [TEST_LOCK_NAME]);
        await truncateApplicationTables(client);

        if (seed) {
            await seedDemoData(client, demonstrationDate);
        }

        return await callback({ client, target });
    } finally {
        if (transactionStarted) {
            await client.query("ROLLBACK");
        }
        client.release();
        await pool.end();
    }
}

async function setupCommittedTestDatabase({ seed = true, demonstrationDate = TEST_DEMO_DATE } = {}) {
    const { client, pool, target } = await openTestDatabase();
    let transactionStarted = false;

    try {
        await client.query("BEGIN");
        transactionStarted = true;
        await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [TEST_LOCK_NAME]);
        await truncateApplicationTables(client);

        if (seed) {
            await seedDemoData(client, demonstrationDate);
        }

        await client.query("COMMIT");
        transactionStarted = false;

        let closed = false;
        return {
            client,
            target,
            close: async () => {
                if (closed) {
                    return;
                }

                closed = true;
                try {
                    await client.query("BEGIN");
                    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [TEST_LOCK_NAME]);
                    await truncateApplicationTables(client);
                    await client.query("COMMIT");
                } finally {
                    client.release();
                    await pool.end();
                }
            },
        };
    } catch (error) {
        if (transactionStarted) {
            await client.query("ROLLBACK").catch(() => {});
        }
        client.release();
        await pool.end();
        throw error;
    }
}

module.exports = {
    TEST_DATABASE_NAME,
    TEST_DEMO_DATE,
    getTestConnectionTarget,
    openTestDatabase,
    setupCommittedTestDatabase,
    truncateApplicationTables,
    verifyConnectedTestDatabase,
    withTestDatabase,
};
