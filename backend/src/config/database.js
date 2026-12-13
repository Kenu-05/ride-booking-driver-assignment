const dotenv = require("dotenv");
const { Pool } = require("pg");

// Load configuration before constructing the pool so DATABASE_URL is available
// regardless of which backend module imports this file first.
dotenv.config();

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: 5000,
});

// Prevent unexpected idle-client errors from crashing the backend process.
pool.on("error", (error) => {
    console.error("Unexpected PostgreSQL pool error", error);
});

module.exports = pool;
