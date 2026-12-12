import { Router } from "express";
import { listTransactions, getTransaction } from "../controllers/transaction.controller.js";
import { listTransactionsQuery } from "../validators/transaction.validator.js";
import { mongoIdParam, pagingRules } from "../validators/common.js";
import validate from "../middleware/validate.js";
import { protect, authorize } from "../middleware/auth.js";

const router = Router();
router.get("/", protect, authorize("client", "freelancer"), listTransactionsQuery, pagingRules, validate, listTransactions);
router.get("/:id", protect, mongoIdParam("id"), validate, getTransaction);
export default router;
