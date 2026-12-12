import { Router } from "express";
import { register, verifyAccount, resendVerification, login, logout, me } from "../controllers/auth.controller.js";
import { registerRules, verifyRules, resendVerificationRules, loginRules } from "../validators/auth.validator.js";
import validate from "../middleware/validate.js";
import { protect } from "../middleware/auth.js";
import { authLimiter } from "../middleware/rateLimit.js";

const router = Router();
router.post("/register", authLimiter, registerRules, validate, register);
router.post("/verify", authLimiter, verifyRules, validate, verifyAccount);
router.post("/resend-verification", authLimiter, resendVerificationRules, validate, resendVerification);
router.post("/login", authLimiter, loginRules, validate, login);
router.post("/logout", logout);
router.get("/me", protect, me);
export default router;
