import { Router } from "express";
import { getAdminStats, listAdminUsers, setAdminUserStatus, listAdminProjects, setAdminProjectStatus, listAdminLogs } from "../controllers/admin.controller.js";
import { protect, authorize } from "../middleware/auth.js";
import { mongoIdParam, pagingRules } from "../validators/common.js";
import validate from "../middleware/validate.js";
import sanitize from "../middleware/sanitize.js";

const router = Router();
router.use(protect, authorize("admin"));
router.get("/stats", getAdminStats);
router.get("/users", pagingRules, validate, listAdminUsers);
router.patch("/users/:id/status", mongoIdParam("id"), sanitize, validate, setAdminUserStatus);
router.get("/projects", pagingRules, validate, listAdminProjects);
router.patch("/projects/:id/status", mongoIdParam("id"), sanitize, validate, setAdminProjectStatus);
router.get("/logs", pagingRules, validate, listAdminLogs);
export default router;
