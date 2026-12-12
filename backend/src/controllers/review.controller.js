import Review from "../models/Review.js";
import Contract from "../models/Contract.js";
import User from "../models/User.js";
import ApiError from "../utils/ApiError.js";
import asyncHandler from "../utils/asyncHandler.js";
import { parsePagination, pageInfo } from "../utils/pagination.js";
import { notifySafe } from "../services/notify.js";
import { getRatingSummary } from "../services/rating.js";

const USER_FIELDS = "fullName username avatar role";

export const createReview = asyncHandler(async (req, res) => {
  const { contract: contractId, rating, comment = "" } = req.body;
  const contract = await Contract.findById(contractId);
  if (!contract) throw new ApiError(404, "Contract not found");

  const isClient = contract.client.equals(req.user._id);
  const isFreelancer = contract.freelancer.equals(req.user._id);
  if (!isClient && !isFreelancer) throw new ApiError(403, "You are not part of this contract");
  if (contract.status !== "completed") {
    throw new ApiError(409, "You can leave a review only after the contract is completed");
  }

  const reviewee = isClient ? contract.freelancer : contract.client; // never taken from the body
  let review;
  try {
    review = await Review.create({
      contract: contract._id, reviewer: req.user._id, reviewee, rating, comment,
    });
  } catch (err) {
    if (err.code === 11000) throw new ApiError(409, "You have already reviewed this contract");
    throw err;
  }

  await notifySafe(reviewee, {
    type: "review_received", title: "You received a review",
    message: `${req.user.fullName} rated you ${rating}/5`, link: `/contracts/${contract._id}`,
  });
  res.status(201).json({ success: true, message: "Review submitted", data: review });
});

// Public: everything shown on a profile page.
export const userReviews = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.userId).select("fullName username avatar role status");
  if (!user || user.role === "admin") throw new ApiError(404, "User not found");

  const filter = { reviewee: user._id };
  const paging = parsePagination(req.query, { defaultLimit: 10 });
  const [reviews, total, summary] = await Promise.all([
    Review.find(filter).sort("-createdAt").skip(paging.skip).limit(paging.limit)
      .populate("reviewer", USER_FIELDS)
      .populate({ path: "contract", select: "project", populate: { path: "project", select: "title" } })
      .lean(),
    Review.countDocuments(filter),
    getRatingSummary(user._id),
  ]);
  res.json({ success: true, data: reviews, summary, pagination: pageInfo(paging, total) });
});

export const myReviews = asyncHandler(async (req, res) => {
  const given = req.query.direction === "given";
  const filter = given ? { reviewer: req.user._id } : { reviewee: req.user._id };
  const paging = parsePagination(req.query, { defaultLimit: 10 });
  const [reviews, total] = await Promise.all([
    Review.find(filter).sort("-createdAt").skip(paging.skip).limit(paging.limit)
      .populate("reviewer", USER_FIELDS).populate("reviewee", USER_FIELDS).lean(),
    Review.countDocuments(filter),
  ]);
  res.json({ success: true, data: reviews, pagination: pageInfo(paging, total) });
});

export const contractReviews = asyncHandler(async (req, res) => {
  const contract = await Contract.findById(req.params.contractId);
  if (!contract) throw new ApiError(404, "Contract not found");
  const isParty = contract.client.equals(req.user._id) || contract.freelancer.equals(req.user._id);
  if (!isParty && req.user.role !== "admin") throw new ApiError(403, "You are not part of this contract");

  const reviews = await Review.find({ contract: contract._id })
    .populate("reviewer", USER_FIELDS).populate("reviewee", USER_FIELDS).lean();
  const hasReviewed = reviews.some((r) => r.reviewer._id.equals(req.user._id));
  res.json({
    success: true, data: reviews,
    viewer: { hasReviewed, canReview: isParty && contract.status === "completed" && !hasReviewed },
  });
});
