import { Router } from "express";
import { listConversations, startConversation, listMessages, sendMessage, markConversationRead } from "../controllers/messaging.controller.js";
import { protect, authorize } from "../middleware/auth.js";
import { mongoIdParam, pagingRules } from "../validators/common.js";
import validate from "../middleware/validate.js";
import sanitize from "../middleware/sanitize.js";

const router = Router();
const parties = [protect, authorize("client", "freelancer")];
router.get("/", ...parties, pagingRules, validate, listConversations);
router.post("/", ...parties, sanitize, startConversation);
router.get("/:id/messages", ...parties, mongoIdParam("id"), pagingRules, validate, listMessages);
router.post("/:id/messages", ...parties, mongoIdParam("id"), sanitize, validate, sendMessage);
router.patch("/:id/read", ...parties, mongoIdParam("id"), validate, markConversationRead);
export default router;
