import { Router } from "express";
import { getPublicProfile, updateMyProfile } from "../controllers/profile.controller.js";
import { protect } from "../middleware/auth.js";
import { mongoIdParam } from "../validators/common.js";
import validate from "../middleware/validate.js";

const router = Router();
router.get("/:userId", mongoIdParam("userId"), validate, getPublicProfile);
router.put("/me", protect, updateMyProfile);
export default router;
