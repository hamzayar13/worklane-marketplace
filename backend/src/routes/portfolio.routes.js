import { Router } from "express";
import { listUserPortfolio, createPortfolioItem, updatePortfolioItem, deletePortfolioItem } from "../controllers/portfolio.controller.js";
import { protect, authorize } from "../middleware/auth.js";
import { imageUpload, uploadErrorCleanup } from "../middleware/upload.js";
import { mongoIdParam } from "../validators/common.js";
import validate from "../middleware/validate.js";
import sanitize from "../middleware/sanitize.js";

const router = Router();
router.get("/user/:userId", mongoIdParam("userId"), validate, listUserPortfolio);
router.post("/", protect, authorize("freelancer"), imageUpload.array("images", 6), sanitize, createPortfolioItem);
router.put("/:id", protect, authorize("freelancer"), mongoIdParam("id"), imageUpload.array("images", 6), sanitize, validate, updatePortfolioItem);
router.delete("/:id", protect, authorize("freelancer"), mongoIdParam("id"), validate, deletePortfolioItem);
router.use(uploadErrorCleanup);
export default router;
