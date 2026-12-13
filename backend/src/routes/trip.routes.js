const express = require("express");

const tripController = require("../controllers/trip.controller");
const { authenticate } = require("../middleware/authenticate");
const { authorize } = require("../middleware/authorize");

const router = express.Router();

router.get("/", authenticate, tripController.list);
router.get("/:id", authenticate, tripController.getById);
router.post(
    "/",
    authenticate,
    authorize("DISPATCHER"),
    tripController.create,
);

module.exports = router;
