import { body, query } from "express-validator";

export const listContractsQuery = [
  query("status").optional().isIn(["active", "submitted", "completed", "cancelled"])
    .withMessage("Invalid status filter"),
];

export const submitWorkRules = [
  body("message").isString().trim().isLength({ min: 10, max: 3000 })
    .withMessage("Describe your delivery in 10-3000 characters"),
];

export const approveRules = [
  body("feedback").optional({ values: "falsy" }).isString().trim().isLength({ max: 2000 })
    .withMessage("Feedback is too long (max 2000)"),
];

export const revisionRules = [
  body("feedback").isString().trim().isLength({ min: 10, max: 2000 })
    .withMessage("Explain what needs to change (10-2000 characters)"),
];

export const cancelRules = [
  body("reason").isString().trim().isLength({ min: 5, max: 500 })
    .withMessage("Give a reason (5-500 characters)"),
];
