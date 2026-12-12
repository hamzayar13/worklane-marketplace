import { Router } from "express";
import { createReview, userReviews, myReviews, contractReviews } from "../controllers/review.controller.js";
import { createReviewRules, myReviewsQuery } from "../validators/review.validator.js";
import { mongoIdParam, pagingRules } from "../validators/common.js";
import validate from "../middleware/validate.js";
import { protect, authorize } from "../middleware/auth.js";

const router = Router();
const parties = authorize("client", "freelancer");

router.post("/", protect, parties, createReviewRules, validate, createReview);
router.get("/mine", protect, parties, myReviewsQuery, pagingRules, validate, myReviews);
router.get("/user/:userId", mongoIdParam("userId"), pagingRules, validate, userReviews); // public
router.get("/contract/:contractId", protect, mongoIdParam("contractId"), validate, contractReviews);

export default router;
