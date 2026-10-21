const express = require("express");
const router = express.Router();
const auth = require("../middleware/auth");
const { roleGuard } = require("../middleware/roleGuard");
const {
  getUserNotificationsController,
  markNotificationAsReadController,
  deleteNotificationController,
} = require("../controllers/notificationController");
const {
  notificationListQuerySchema,
} = require("../validations/notificationQueryValidation");

//گرفتن notification
router.get("/", auth, notificationListQuerySchema, getUserNotificationsController);
//read کردن notif
router.patch("/:id/read", auth, markNotificationAsReadController);
router.delete("/:id", auth, deleteNotificationController);

module.exports = router;
