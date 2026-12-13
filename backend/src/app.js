
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const pool = require("./config/database");

const app = express();

// Global middleware
app.use(helmet());

app.use(
    cors({
        origin: process.env.CLIENT_URL || "http://localhost:5173",
    })
);

app.use(express.json());

// Health check endpoint
app.get("/api/health", (req, res) => {
    res.status(200).json({
        success: true,
        message: "RideDispatch API is running",
    });
});

app.get("/api/health/db", async (req, res) => {
    try {
        await pool.query("SELECT 1");

        res.status(200).json({
            success: true,
            message: "Database connection is healthy",
        });
    } catch (error) {
        console.error("Database health check failed", error);

        res.status(503).json({
            success: false,
            message: "Database connection is unavailable",
        });
    }
});

module.exports = app;
