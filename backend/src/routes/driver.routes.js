const express = require("express");

const driverController = require("../controllers/driver.controller");
const { authenticate } = require("../middleware/authenticate");
const { authorize } = require("../middleware/authorize");

const router = express.Router();

router.get(
    "/",
    authenticate,
    authorize("DISPATCHER"),
    driverController.listAvailability,
);

module.exports = router;
