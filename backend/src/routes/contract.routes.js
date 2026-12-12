import { Router } from "express";
import {
  listContracts, getContract, listSubmissions, submitWork, approveWork, requestRevision, cancelContract,
} from "../controllers/contract.controller.js";
import {
  listContractsQuery, submitWorkRules, approveRules, revisionRules, cancelRules,
} from "../validators/contract.validator.js";
import { mongoIdParam, pagingRules } from "../validators/common.js";
import validate from "../middleware/validate.js";
import sanitize from "../middleware/sanitize.js";
import { protect, authorize } from "../middleware/auth.js";
import { attachmentUpload, uploadErrorCleanup } from "../middleware/upload.js";

const router = Router();
const id = mongoIdParam("id");
const parties = authorize("client", "freelancer");

router.get("/", protect, parties, listContractsQuery, pagingRules, validate, listContracts);
router.get("/:id", protect, id, validate, getContract); // clients, freelancers (and admins) of this contract
router.get("/:id/submissions", protect, id, validate, listSubmissions);

router.post("/:id/submissions", protect, authorize("freelancer"), id,
  attachmentUpload.single("attachment"), sanitize, submitWorkRules, validate, submitWork);
router.post("/:id/approve", protect, authorize("client"), id, approveRules, validate, approveWork);
router.post("/:id/request-revision", protect, authorize("client"), id, revisionRules, validate, requestRevision);
router.post("/:id/cancel", protect, parties, id, cancelRules, validate, cancelContract);

router.use(uploadErrorCleanup);
export default router;
