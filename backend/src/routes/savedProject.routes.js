import { Router } from "express";
import { savedIds, listSaved, saveProject, unsaveProject } from "../controllers/savedProject.controller.js";
import { mongoIdParam, pagingRules } from "../validators/common.js";
import validate from "../middleware/validate.js";
import { protect, authorize } from "../middleware/auth.js";

const router = Router();
router.use(protect, authorize("freelancer"));

router.get("/", pagingRules, validate, listSaved);
router.get("/ids", savedIds); // before "/:projectId"
router.post("/:projectId", mongoIdParam("projectId"), validate, saveProject);
router.delete("/:projectId", mongoIdParam("projectId"), validate, unsaveProject);

export default router;
