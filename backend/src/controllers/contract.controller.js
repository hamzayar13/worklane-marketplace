import Contract from "../models/Contract.js";
import Project from "../models/Project.js";
import WorkSubmission from "../models/WorkSubmission.js";
import Transaction from "../models/Transaction.js";
import Review from "../models/Review.js";
import ApiError from "../utils/ApiError.js";
import asyncHandler from "../utils/asyncHandler.js";
import { parsePagination, pageInfo } from "../utils/pagination.js";
import { publicPath } from "../middleware/upload.js";
import { notifySafe } from "../services/notify.js";
import { ensurePaymentTransaction } from "../services/transaction.js";

const USER_FIELDS = "fullName username avatar";

async function loadParticipantContract(req) {
  const contract = await Contract.findById(req.params.id);
  if (!contract) throw new ApiError(404, "Contract not found");
  const isClient = contract.client.equals(req.user._id);
  const isFreelancer = contract.freelancer.equals(req.user._id);
  if (!isClient && !isFreelancer && req.user.role !== "admin") {
    throw new ApiError(403, "You are not part of this contract");
  }
  return { contract, isClient, isFreelancer };
}

const requireClient = (ctx) => {
  if (!ctx.isClient) throw new ApiError(403, "Only the client of this contract can do that");
};

const stateError = (status, action) =>
  new ApiError(409, `Cannot ${action}: the contract is ${status}`);

// ---------- read ----------
export const listContracts = asyncHandler(async (req, res) => {
  const filter = req.user.role === "client" ? { client: req.user._id } : { freelancer: req.user._id };
  if (req.query.status) filter.status = req.query.status;
  const paging = parsePagination(req.query, { defaultLimit: 10 });

  const [contracts, total] = await Promise.all([
    Contract.find(filter).sort("-createdAt").skip(paging.skip).limit(paging.limit)
      .populate("project", "title status")
      .populate("client", USER_FIELDS).populate("freelancer", USER_FIELDS).lean(),
    Contract.countDocuments(filter),
  ]);
  res.json({ success: true, data: contracts, pagination: pageInfo(paging, total) });
});

export const getContract = asyncHandler(async (req, res) => {
  const ctx = await loadParticipantContract(req);
  const { contract, isClient, isFreelancer } = ctx;

  const [populated, transaction, reviews] = await Promise.all([
    Contract.findById(contract._id)
      .populate("project", "title status description budgetType category")
      .populate("client", USER_FIELDS).populate("freelancer", USER_FIELDS).lean(),
    Transaction.findOne({ contract: contract._id, type: "payment" }).lean(),
    Review.find({ contract: contract._id }).select("reviewer").lean(),
  ]);
  const hasReviewed = reviews.some((r) => r.reviewer.equals(req.user._id));

  res.json({
    success: true,
    data: {
      contract: populated,
      transaction,
      viewer: {
        role: isClient ? "client" : isFreelancer ? "freelancer" : "admin",
        canSubmitWork: isFreelancer && contract.status === "active",
        canApprove: isClient && contract.status === "submitted",
        canRequestRevision: isClient && contract.status === "submitted",
        canCancel: (isClient || isFreelancer) && contract.status === "active",
        canReview: (isClient || isFreelancer) && contract.status === "completed" && !hasReviewed,
        hasReviewed,
      },
    },
  });
});

export const listSubmissions = asyncHandler(async (req, res) => {
  const { contract } = await loadParticipantContract(req);
  const submissions = await WorkSubmission.find({ contract: contract._id }).sort("round").lean();
  res.json({ success: true, data: submissions });
});

// ---------- freelancer: deliver work ----------
export const submitWork = asyncHandler(async (req, res) => {
  const ctx = await loadParticipantContract(req);
  if (!ctx.isFreelancer) throw new ApiError(403, "Only the freelancer on this contract can submit work");
  const { contract } = ctx;
  if (contract.status === "submitted") throw new ApiError(409, "Your last delivery is still waiting for the client's review");
  if (contract.status !== "active") throw stateError(contract.status, "submit work");

  const attachment = req.file ? publicPath(req.file) : "";
  const { message } = req.body;

  // Winner of a double-click race is the only one that gets past this guarded update.
  const updated = await Contract.findOneAndUpdate(
    { _id: contract._id, freelancer: req.user._id, status: "active" },
    {
      $set: {
        status: "submitted", isOpen: true,
        submission: { message, attachment, submittedAt: new Date() },
      },
      $inc: { submissionsCount: 1 },
    },
    { returnDocument: "after" }
  );
  if (!updated) throw new ApiError(409, "This contract changed. Refresh and try again.");

  let submission;
  try {
    submission = await WorkSubmission.create({
      contract: contract._id, freelancer: req.user._id, round: updated.submissionsCount, message, attachment,
    });
  } catch (err) {
    await Contract.updateOne({ _id: contract._id, status: "submitted" },
      { status: "active", $inc: { submissionsCount: -1 } });
    throw err;
  }

  await notifySafe(contract.client, {
    type: "work_submitted", title: "Work submitted",
    message: `${req.user.fullName} delivered work (round ${submission.round}). Review it now.`,
    link: `/contracts/${contract._id}`,
  });
  res.status(201).json({ success: true, message: "Work submitted", data: { submission, contract: updated } });
});

// ---------- client: review delivery ----------
// Safe to repeat: every step is idempotent, so a client retry after a partial failure repairs the data.
async function finalizeCompletion(contract, feedback) {
  await WorkSubmission.updateOne(
    { contract: contract._id, round: contract.submissionsCount, status: "pending" },
    { status: "approved", feedback: feedback || "", reviewedAt: new Date() }
  );
  await Project.updateOne({ _id: contract.project, status: "in_progress" }, { status: "completed" });
  return ensurePaymentTransaction(contract);
}

export const approveWork = asyncHandler(async (req, res) => {
  const ctx = await loadParticipantContract(req);
  requireClient(ctx);
  const { contract } = ctx;
  const feedback = req.body.feedback || "";

  const done = await Contract.findOneAndUpdate(
    { _id: contract._id, client: req.user._id, status: "submitted" },
    { status: "completed", isOpen: false, completedAt: new Date() },
    { returnDocument: "after" }
  );

  if (!done) {
    // Read again: with a double click, the other request may have completed it after ours loaded it.
    const current = await Contract.findById(contract._id);
    if (current.status === "completed") { // double click / retry
      const { transaction } = await finalizeCompletion(current, feedback);
      return res.json({ success: true, message: "Contract was already completed", data: { contract: current, transaction } });
    }
    throw current.status === "active"
      ? new ApiError(409, "The freelancer has not submitted any work to approve yet")
      : stateError(current.status, "approve work");
  }

  const { transaction } = await finalizeCompletion(done, feedback);

  await notifySafe(done.freelancer, {
    type: "work_approved", title: "Work approved",
    message: "The client approved your delivery. The contract is complete.", link: `/contracts/${done._id}`,
  });
  await notifySafe(done.freelancer, {
    type: "payment", title: "Simulated payment recorded",
    message: `${transaction.amount} (simulated) for this contract. No real money moved.`,
    link: `/contracts/${done._id}`,
  });
  res.json({ success: true, message: "Work approved. Contract completed.", data: { contract: done, transaction } });
});

export const requestRevision = asyncHandler(async (req, res) => {
  const ctx = await loadParticipantContract(req);
  requireClient(ctx);
  const { contract } = ctx;

  const updated = await Contract.findOneAndUpdate(
    { _id: contract._id, client: req.user._id, status: "submitted" },
    { status: "active", isOpen: true }, { returnDocument: "after" }
  );
  if (!updated) {
    throw contract.status === "active"
      ? new ApiError(409, "There is no submitted work to send back")
      : stateError(contract.status, "request a revision");
  }

  await WorkSubmission.updateOne(
    { contract: contract._id, round: updated.submissionsCount, status: "pending" },
    { status: "revision_requested", feedback: req.body.feedback, reviewedAt: new Date() }
  );
  await notifySafe(updated.freelancer, {
    type: "work_submitted", title: "Revision requested",
    message: "The client asked for changes to your delivery.", link: `/contracts/${updated._id}`,
  });
  res.json({ success: true, message: "Revision requested", data: { contract: updated } });
});

// ---------- either party ----------
// Only while "active". Once work is submitted the client must approve or request a revision.
export const cancelContract = asyncHandler(async (req, res) => {
  const ctx = await loadParticipantContract(req);
  if (!ctx.isClient && !ctx.isFreelancer) throw new ApiError(403, "Only the client or freelancer can cancel");
  const { contract } = ctx;

  const cancelled = await Contract.findOneAndUpdate(
    { _id: contract._id, status: "active", $or: [{ client: req.user._id }, { freelancer: req.user._id }] },
    {
      status: "cancelled", isOpen: false,
      cancelledBy: req.user._id, cancelReason: req.body.reason, cancelledAt: new Date(),
    },
    { returnDocument: "after" }
  );
  if (!cancelled) {
    throw contract.status === "submitted"
      ? new ApiError(409, "Work has been submitted. The client must approve it or request a revision.")
      : stateError(contract.status, "cancel");
  }

  // The listing reopens so the client can hire someone else (other freelancers may re-apply).
  await Project.updateOne({ _id: contract.project, status: "in_progress" }, { status: "open" });

  const other = ctx.isClient ? contract.freelancer : contract.client;
  await notifySafe(other, {
    type: "project_status", title: "Contract cancelled",
    message: `${req.user.fullName} cancelled the contract: ${req.body.reason}`.slice(0, 300),
    link: `/contracts/${contract._id}`,
  });
  res.json({ success: true, message: "Contract cancelled", data: { contract: cancelled } });
});
