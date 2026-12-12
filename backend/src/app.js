
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");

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

module.exports = app;
