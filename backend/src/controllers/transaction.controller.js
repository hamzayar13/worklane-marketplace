import Transaction from "../models/Transaction.js";
import ApiError from "../utils/ApiError.js";
import asyncHandler from "../utils/asyncHandler.js";
import { parsePagination, pageInfo } from "../utils/pagination.js";

const USER_FIELDS = "fullName username avatar";
const NOTICE = "Simulated transactions only. No real money is moved.";

export const listTransactions = asyncHandler(async (req, res) => {
  // Clients see what they paid, freelancers what they received.
  const side = req.user.role === "client" ? "payer" : "payee";
  const filter = { [side]: req.user._id };
  if (req.query.type) filter.type = req.query.type;
  if (req.query.status) filter.status = req.query.status;
  const paging = parsePagination(req.query, { defaultLimit: 10 });

  const [transactions, total, [totals]] = await Promise.all([
    Transaction.find(filter).sort("-createdAt").skip(paging.skip).limit(paging.limit)
      .populate({ path: "contract", select: "project status", populate: { path: "project", select: "title" } })
      .populate("payer", USER_FIELDS).populate("payee", USER_FIELDS).lean(),
    Transaction.countDocuments(filter),
    Transaction.aggregate([
      { $match: { ...filter, status: "completed", type: "payment" } },
      { $group: { _id: null, totalAmount: { $sum: "$amount" }, count: { $sum: 1 } } },
    ]),
  ]);

  res.json({
    success: true, notice: NOTICE, data: transactions, pagination: pageInfo(paging, total),
    // totalAmount = completed payments across ALL pages (client: total spent, freelancer: total earned)
    summary: { totalAmount: totals?.totalAmount || 0, completedCount: totals?.count || 0 },
  });
});

export const getTransaction = asyncHandler(async (req, res) => {
  const tx = await Transaction.findById(req.params.id)
    .populate({ path: "contract", select: "project status price", populate: { path: "project", select: "title" } })
    .populate("payer", USER_FIELDS).populate("payee", USER_FIELDS).lean();
  if (!tx) throw new ApiError(404, "Transaction not found");
  const mine = tx.payer._id.equals(req.user._id) || tx.payee._id.equals(req.user._id);
  if (!mine && req.user.role !== "admin") throw new ApiError(403, "You cannot view this transaction");
  res.json({ success: true, notice: NOTICE, data: tx });
});
