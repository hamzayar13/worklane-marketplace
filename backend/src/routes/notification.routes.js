import { Router } from "express";
import { listNotifications, markNotificationRead, markAllNotificationsRead } from "../controllers/notification.controller.js";
import { protect } from "../middleware/auth.js";
import { mongoIdParam, pagingRules } from "../validators/common.js";
import validate from "../middleware/validate.js";

const router = Router();
router.use(protect);
router.get("/", pagingRules, validate, listNotifications);
router.patch("/read-all", markAllNotificationsRead);
router.patch("/:id/read", mongoIdParam("id"), validate, markNotificationRead);
export default router;
