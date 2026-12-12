import { Router } from "express";
import {
  createProposal, myProposals, updateProposal, withdrawProposal, getProposal,
  rejectProposal, acceptProposal,
} from "../controllers/proposal.controller.js";
import {
  createProposalRules, updateProposalRules, listProposalsQuery,
} from "../validators/proposal.validator.js";
import { mongoIdParam, pagingRules } from "../validators/common.js";
import validate from "../middleware/validate.js";
import sanitize from "../middleware/sanitize.js";
import { protect, authorize } from "../middleware/auth.js";
import { attachmentUpload, uploadErrorCleanup } from "../middleware/upload.js";

const router = Router();
const id = mongoIdParam("id");
const attach = [attachmentUpload.single("attachment"), sanitize]; // sanitize AGAIN: multer fills req.body after the global one ran

router.post("/", protect, authorize("freelancer"), ...attach, createProposalRules, validate, createProposal);
router.get("/mine", protect, authorize("freelancer"), listProposalsQuery, pagingRules, validate, myProposals); // before "/:id"

router.get("/:id", protect, id, validate, getProposal);
router.put("/:id", protect, authorize("freelancer"), id, ...attach, updateProposalRules, validate, updateProposal);
router.patch("/:id/withdraw", protect, authorize("freelancer"), id, validate, withdrawProposal);
router.post("/:id/accept", protect, authorize("client"), id, validate, acceptProposal);
router.post("/:id/reject", protect, authorize("client"), id, validate, rejectProposal);

router.use(uploadErrorCleanup);
export default router;
