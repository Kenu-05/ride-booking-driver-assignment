const dotenv = require("dotenv");
const { Pool } = require("pg");

// Load configuration before constructing the pool so DATABASE_URL is available
// regardless of which backend module imports this file first.
dotenv.config();

const isTestProcess = process.env.NODE_ENV === "test";
const connectionString = isTestProcess
    ? process.env.TEST_DATABASE_URL
    : process.env.DATABASE_URL;

if (!connectionString) {
    throw new Error(isTestProcess
        ? "TEST_DATABASE_URL is required when NODE_ENV=test"
        : "DATABASE_URL is required for the application database pool");
}

const pool = new Pool({
    connectionString,
    connectionTimeoutMillis: 5000,
});

// Prevent unexpected idle-client errors from crashing the backend process.
pool.on("error", (error) => {
    console.error("Unexpected PostgreSQL pool error", error);
});

module.exports = pool;
