const readline = require("node:readline/promises");

const pool = require("../config/database");
const {
    DEMO_DATE,
    DEMO_SEED_NAME,
    seedDemoData,
} = require("./seed");

const APPROVED_DATABASES = new Set(["ride_dispatch", "ride_dispatch_test"]);
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);

function getApprovedConnectionTarget() {
    const connectionString = process.env.DATABASE_URL;

    if (!connectionString) {
        throw new Error("db:reset requires DATABASE_URL to be explicitly configured");
    }

    let url;
    try {
        url = new URL(connectionString);
    } catch (error) {
        throw new Error("db:reset requires a valid DATABASE_URL");
    }

    if (!new Set(["postgres:", "postgresql:"]).has(url.protocol)) {
        throw new Error("db:reset requires a PostgreSQL DATABASE_URL");
    }

    const databaseName = decodeURIComponent(url.pathname.replace(/^\/+/, ""));
    const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();

    if (!APPROVED_DATABASES.has(databaseName)) {
        throw new Error("db:reset is allowed only for ride_dispatch or ride_dispatch_test");
    }

    if (!LOCAL_HOSTS.has(host)) {
        throw new Error("db:reset is allowed only for local database hosts");
    }

    return { databaseName, host };
}

async function verifyConnectedDatabase(client, target) {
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

    if (connected.database_name !== target.databaseName) {
        throw new Error("Connected database does not match the approved DATABASE_URL target");
    }

    if (!LOCAL_HOSTS.has(connectedHost)) {
        throw new Error("Connected PostgreSQL server is not local");
    }
}

async function confirmReset(databaseName) {
    if (!process.stdin.isTTY || !process.stdout.isTTY) {
        throw new Error("db:reset requires an interactive terminal confirmation");
    }

    const prompt = readline.createInterface({
        input: process.stdin,
        output: process.stdout,
    });

    try {
        const answer = await prompt.question(
            `This will delete all RideDispatch data in ${databaseName}. Type RESET ${databaseName} to continue: `,
        );
        return answer.trim() === `RESET ${databaseName}`;
    } finally {
        prompt.close();
    }
}

async function runReset() {
    const target = getApprovedConnectionTarget();
    let client;
    let transactionStarted = false;

    try {
        client = await pool.connect();
        await verifyConnectedDatabase(client, target);

        if (!(await confirmReset(target.databaseName))) {
            console.log("Reset cancelled; no data was changed.");
            return;
        }

        await client.query("BEGIN");
        transactionStarted = true;
        await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [DEMO_SEED_NAME]);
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
        await seedDemoData(client, DEMO_DATE);
        await client.query("COMMIT");
        transactionStarted = false;
        console.log(`Database reset and demo seed completed for ${target.databaseName}`);
    } catch (error) {
        if (client && transactionStarted) {
            await client.query("ROLLBACK").catch((rollbackError) => {
                console.error("Failed to roll back database reset", rollbackError);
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

if (require.main === module) {
    runReset().catch((error) => {
        console.error("Database reset failed", error);
        process.exitCode = 1;
    });
}

module.exports = {
    getApprovedConnectionTarget,
    verifyConnectedDatabase,
};
