import { param, query } from "express-validator";

// Validate an ObjectId URL parameter, e.g. mongoIdParam("projectId").
export const mongoIdParam = (name = "id") =>
  param(name).isMongoId().withMessage(`Invalid ${name}`);

export const pagingRules = [
  query("page").optional().isInt({ min: 1 }).withMessage("page must be a positive integer"),
  query("limit").optional().isInt({ min: 1, max: 50 }).withMessage("limit must be between 1 and 50"),
];
