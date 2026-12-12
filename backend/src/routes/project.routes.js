import { Router } from "express";
import {
  listProjects, getProject, createProject, myProjects,
  updateProject, setProjectStatus, deleteProject,
} from "../controllers/project.controller.js";
import {
  createProjectRules, updateProjectRules, statusRules, idParam,
} from "../validators/project.validator.js";
import { listProjectProposals } from "../controllers/proposal.controller.js";
import { listProposalsQuery } from "../validators/proposal.validator.js";
import { pagingRules } from "../validators/common.js";
import validate from "../middleware/validate.js";
import { protect, optionalAuth, authorize } from "../middleware/auth.js";

const router = Router();

router.get("/", optionalAuth, listProjects); // public marketplace search, personalised for signed-in freelancers
router.get("/mine", protect, authorize("client"), myProjects); // must be before "/:id"
router.post("/", protect, authorize("client"), createProjectRules, validate, createProject);

router.get("/:id", optionalAuth, idParam, validate, getProject);
router.get("/:id/proposals", protect, authorize("client"), idParam, listProposalsQuery, pagingRules, validate, listProjectProposals);
router.put("/:id", protect, authorize("client"), idParam, updateProjectRules, validate, updateProject);
router.patch("/:id/status", protect, authorize("client"), idParam, statusRules, validate, setProjectStatus);
router.delete("/:id", protect, authorize("client"), idParam, validate, deleteProject);

export default router;
