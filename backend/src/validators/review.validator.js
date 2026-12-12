import { body, query } from "express-validator";

export const createReviewRules = [
  body("contract").isMongoId().withMessage("Invalid contract"),
  body("rating")
    .isInt({ min: 1, max: 5 })
    .withMessage("Rating must be a whole number from 1 to 5")
    .toInt(),
  body("comment")
    .optional({ values: "falsy" })
    .isString()
    .trim()
    .isLength({ max: 1500 })
    .withMessage("Comment is too long (max 1500)"),
];

export const myReviewsQuery = [
  query("direction")
    .optional()
    .isIn(["received", "given"])
    .withMessage("direction must be received or given"),
];
