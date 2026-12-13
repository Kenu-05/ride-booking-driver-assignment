const express = require("express");

const tripController = require("../controllers/trip.controller");
const assignmentController = require("../controllers/assignment.controller");
const transitionController = require("../controllers/transition.controller");
const { authenticate } = require("../middleware/authenticate");
const { authorize } = require("../middleware/authorize");

const router = express.Router();

router.get("/", authenticate, tripController.list);
router.get("/:id", authenticate, tripController.getById);
router.get("/:id/activity", authenticate, transitionController.activity);
router.post(
    "/:id/assign",
    authenticate,
    authorize("DISPATCHER"),
    assignmentController.assign,
);
router.post(
    "/:id/transition",
    authenticate,
    transitionController.transition,
);
router.post(
    "/",
    authenticate,
    authorize("DISPATCHER"),
    tripController.create,
);

module.exports = router;
