const express = require("express");

const tripController = require("../controllers/trip.controller");
const assignmentController = require("../controllers/assignment.controller");
const { authenticate } = require("../middleware/authenticate");
const { authorize } = require("../middleware/authorize");

const router = express.Router();

router.get("/", authenticate, tripController.list);
router.get("/:id", authenticate, tripController.getById);
router.post(
    "/:id/assign",
    authenticate,
    authorize("DISPATCHER"),
    assignmentController.assign,
);
router.post(
    "/",
    authenticate,
    authorize("DISPATCHER"),
    tripController.create,
);

module.exports = router;
