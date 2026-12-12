import { query } from "express-validator";

export const listTransactionsQuery = [
  query("type")
    .optional()
    .isIn(["payment", "refund"])
    .withMessage("Invalid type filter"),
  query("status")
    .optional()
    .isIn(["pending", "completed", "refunded", "failed"])
    .withMessage("Invalid status filter"),
];
