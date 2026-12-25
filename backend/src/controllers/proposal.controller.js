import Proposal from "../models/Proposal.js";
import Project from "../models/Project.js";
import Contract from "../models/Contract.js";
import FreelancerProfile from "../models/FreelancerProfile.js";
import ApiError from "../utils/ApiError.js";
import asyncHandler from "../utils/asyncHandler.js";
import { parsePagination, pageInfo } from "../utils/pagination.js";
import { publicPath, deleteUploadedFile } from "../middleware/upload.js";
import { notifySafe } from "../services/notify.js";
import { getRatings } from "../services/rating.js";
import { ensureConversation } from "../services/conversation.js";

const USER_FIELDS = "fullName username avatar";
const PROJECT_FIELDS = "title status budgetType budgetMin budgetMax category client proposalsCount";
const DAY_MS = 24 * 60 * 60 * 1000;

// Works with Mongo ObjectIds, strings, and populated objects returned by .lean().
const idValue = (value) => {
  if (value && typeof value === "object" && value._id) return String(value._id);
  return value == null ? "" : String(value);
};
const sameId = (left, right) => idValue(left) === idValue(right);

const SORTS = {
  newest: { createdAt: -1 }, oldest: { createdAt: 1 },
  price_low: { price: 1, createdAt: -1 }, price_high: { price: -1, createdAt: -1 },
};

// Returns the project if it exists and was not removed by an admin.
async function findLiveProject(id) {
  const project = await Project.findById(id);
  if (!project || project.status === "removed") throw new ApiError(404, "Project not found");
  return project;
}

const decrementCount = (projectId) =>
  Project.updateOne({ _id: projectId, proposalsCount: { $gt: 0 } }, { $inc: { proposalsCount: -1 } });

// ---------- freelancer ----------
export const createProposal = asyncHandler(async (req, res) => {
  const { project: projectId, coverLetter, price, deliveryDays, experience = "" } = req.body;

  // Reserve the slot atomically: only succeeds while the project is still open.
  const project = await Project.findOneAndUpdate(
    { _id: projectId, status: "open" },
    { $inc: { proposalsCount: 1 } },
    { returnDocument: "after" }
  ).select("client title");

  if (!project) {
    const exists = await Project.findById(projectId).select("status");
    if (!exists || exists.status === "removed") throw new ApiError(404, "Project not found");
    throw new ApiError(409, "This project is no longer accepting proposals");
  }

  let proposal;
  try {
    proposal = await Proposal.create({
      project: projectId, freelancer: req.user._id, coverLetter, price, deliveryDays, experience,
      attachment: req.file ? publicPath(req.file) : "",
    });
  } catch (err) {
    await decrementCount(projectId); // give the reserved slot back
    if (err.code === 11000) {
      throw new ApiError(409, "You already have an active proposal on this project");
    }
    throw err;
  }

  await notifySafe(project.client, {
    type: "proposal_received",
    title: "New proposal received",
    message: `${req.user.fullName} applied to "${project.title}"`,
    link: `/proposals/${proposal._id}`,
  });

  res.status(201).json({ success: true, message: "Proposal submitted", data: proposal });
});

export const myProposals = asyncHandler(async (req, res) => {
  const filter = { freelancer: req.user._id };
  if (req.query.status) filter.status = req.query.status;
  const paging = parsePagination(req.query, { defaultLimit: 10 });

  const [proposals, total] = await Promise.all([
    Proposal.find(filter).sort(SORTS[req.query.sort] || SORTS.newest).skip(paging.skip).limit(paging.limit)
      .populate({
        path: "project", select: PROJECT_FIELDS,
        populate: [{ path: "category", select: "name slug" }, { path: "client", select: USER_FIELDS }],
      })
      .lean(),
    Proposal.countDocuments(filter),
  ]);
  res.json({ success: true, data: proposals, pagination: pageInfo(paging, total) });
});

export const updateProposal = asyncHandler(async (req, res) => {
  const proposal = await Proposal.findById(req.params.id);
  if (!proposal) throw new ApiError(404, "Proposal not found");
  if (!proposal.freelancer.equals(req.user._id)) throw new ApiError(403, "This is not your proposal");
  if (proposal.status !== "pending") throw new ApiError(409, "Only pending proposals can be edited");

  const project = await Project.findById(proposal.project).select("status");
  if (!project || project.status !== "open") {
    throw new ApiError(409, "This project is no longer open, so the proposal cannot be edited");
  }

  const data = {};
  for (const k of ["coverLetter", "price", "deliveryDays", "experience"]) {
    if (req.body[k] !== undefined) data[k] = req.body[k];
  }
  if (req.file) data.attachment = publicPath(req.file);
  if (!Object.keys(data).length) throw new ApiError(422, "Nothing to update");

  // Guarded update: fails if the client accepted/rejected it a moment ago.
  const updated = await Proposal.findOneAndUpdate(
    { _id: proposal._id, freelancer: req.user._id, status: "pending" },
    { $set: data }, { returnDocument: "after", runValidators: true }
  );
  if (!updated) throw new ApiError(409, "This proposal was just handled by the client and can no longer be edited");

  if (req.file && proposal.attachment) deleteUploadedFile(proposal.attachment); // replaced file
  res.json({ success: true, message: "Proposal updated", data: updated });
});

export const withdrawProposal = asyncHandler(async (req, res) => {
  const proposal = await Proposal.findById(req.params.id);
  if (!proposal) throw new ApiError(404, "Proposal not found");
  if (!proposal.freelancer.equals(req.user._id)) throw new ApiError(403, "This is not your proposal");

  // isLive MUST be set explicitly: atomic updates skip the schema's pre-save hook.
  const withdrawn = await Proposal.findOneAndUpdate(
    { _id: proposal._id, freelancer: req.user._id, status: "pending" },
    { status: "withdrawn", isLive: false }, { returnDocument: "after" }
  );
  if (!withdrawn) {
    throw new ApiError(409, proposal.status === "accepted"
      ? "This proposal was accepted and has a contract, so it cannot be withdrawn"
      : `This proposal is already ${proposal.status}`);
  }
  await decrementCount(proposal.project);
  res.json({ success: true, message: "Proposal withdrawn", data: withdrawn });
});

// ---------- shared ----------
export const getProposal = asyncHandler(async (req, res) => {
  const proposal = await Proposal.findById(req.params.id)
    .populate("freelancer", USER_FIELDS)
    .populate({ path: "project", select: `${PROJECT_FIELDS} description skills`, populate: [{ path: "category", select: "name slug" }, { path: "client", select: USER_FIELDS }] })
    .lean();
  if (!proposal) throw new ApiError(404, "Proposal not found");

  // .lean() turns populated references into plain objects. Their _id values are
  // still ObjectIds, but the populated objects themselves do not have .equals().
  const freelancerId = proposal.freelancer?._id || proposal.freelancer;
  const projectClientId = proposal.project?.client?._id || proposal.project?.client;
  const isOwner = sameId(freelancerId, req.user._id);
  const isProjectClient = sameId(projectClientId, req.user._id);
  const isAdmin = req.user.role === "admin";
  if (!isOwner && !isProjectClient && !isAdmin) throw new ApiError(403, "You cannot view this proposal");
  // Clients never see proposals the freelancer withdrew.
  if (!isOwner && !isAdmin && proposal.status === "withdrawn") throw new ApiError(404, "Proposal not found");

  const extra = {};
  if (!isOwner) {
    const [profile, ratings] = await Promise.all([
      FreelancerProfile.findOne({ user: freelancerId })
        .select("headline skills experienceLevel hourlyRate location").lean(),
      getRatings([freelancerId]),
    ]);
    extra.freelancerProfile = profile;
    extra.freelancerRating = ratings.get(String(freelancerId));
  }
  const contract = proposal.status === "accepted"
    ? await Contract.findOne({ proposal: proposal._id }).select("_id status").lean() : null;

  res.json({ success: true, data: { proposal, contract, ...extra } });
});

// ---------- client ----------
// GET /projects/:id/proposals
export const listProjectProposals = asyncHandler(async (req, res) => {
  const project = await findLiveProject(req.params.id);
  if (!project.client.equals(req.user._id)) throw new ApiError(403, "This is not your project");

  // Withdrawn proposals are never visible to clients.
  const filter = { project: project._id, status: { $ne: "withdrawn" } };
  if (req.query.status === "withdrawn") throw new ApiError(422, "Withdrawn proposals are not visible to clients");
  if (req.query.status) filter.status = req.query.status;

  const paging = parsePagination(req.query, { defaultLimit: 10 });
  const [proposals, total] = await Promise.all([
    Proposal.find(filter).sort(SORTS[req.query.sort] || SORTS.newest).skip(paging.skip).limit(paging.limit)
      .populate("freelancer", USER_FIELDS).lean(),
    Proposal.countDocuments(filter),
  ]);

  const ids = proposals.map((p) => p.freelancer._id);
  const [profiles, ratings] = await Promise.all([
    FreelancerProfile.find({ user: { $in: ids } }).select("user headline skills experienceLevel hourlyRate location").lean(),
    getRatings(ids),
  ]);
  const profileMap = new Map(profiles.map((p) => [String(p.user), p]));
  const data = proposals.map((p) => ({
    ...p,
    freelancerProfile: profileMap.get(String(p.freelancer._id)) || null,
    freelancerRating: ratings.get(String(p.freelancer._id)),
  }));

  res.json({
    success: true, data, pagination: pageInfo(paging, total),
    project: { _id: project._id, title: project.title, status: project.status },
  });
});

export const rejectProposal = asyncHandler(async (req, res) => {
  const proposal = await Proposal.findById(req.params.id);
  if (!proposal) throw new ApiError(404, "Proposal not found");
  const project = await findLiveProject(proposal.project);
  if (!project.client.equals(req.user._id)) throw new ApiError(403, "This is not your project");

  const rejected = await Proposal.findOneAndUpdate(
    { _id: proposal._id, status: "pending" },
    { status: "rejected", isLive: false }, { returnDocument: "after" }
  );
  if (!rejected) throw new ApiError(409, `This proposal is already ${proposal.status}`);

  await notifySafe(proposal.freelancer, {
    type: "proposal_rejected",
    title: "Proposal not selected",
    message: `Your proposal for "${project.title}" was not selected`,
    link: `/proposals/${proposal._id}`,
  });
  res.json({ success: true, message: "Proposal rejected", data: rejected });
});

// Accepting a proposal = hiring. Steps (each guarded so concurrent requests cannot both win,
// and each undone if a later step fails, because standalone MongoDB has no transactions):
//   1. claim the project (open -> in_progress)   2. claim the proposal (pending -> accepted)
//   3. create the contract                       4. reject all other pending proposals
export const acceptProposal = asyncHandler(async (req, res) => {
  const proposal = await Proposal.findById(req.params.id);
  if (!proposal) throw new ApiError(404, "Proposal not found");
  const project = await findLiveProject(proposal.project);
  if (!project.client.equals(req.user._id)) throw new ApiError(403, "This is not your project");
  if (proposal.status !== "pending") throw new ApiError(409, `This proposal is already ${proposal.status}`);

  const claimedProject = await Project.findOneAndUpdate(
    { _id: project._id, client: req.user._id, status: "open" },
    { status: "in_progress" }, { returnDocument: "after" }
  );
  if (!claimedProject) {
    throw new ApiError(409, "This project is not open (it may already have a freelancer, or be closed)");
  }

  const reopenProject = () =>
    Project.updateOne({ _id: project._id, status: "in_progress" }, { status: "open" });

  const accepted = await Proposal.findOneAndUpdate(
    { _id: proposal._id, status: "pending" }, { status: "accepted" }, { returnDocument: "after" }
  );
  if (!accepted) {
    await reopenProject();
    throw new ApiError(409, "This proposal was just withdrawn or changed. Refresh and try again.");
  }

  let contract;
  try {
    contract = await Contract.create({
      project: project._id, proposal: proposal._id,
      client: req.user._id, freelancer: proposal.freelancer,
      price: proposal.price, deliveryDays: proposal.deliveryDays,
      deadline: new Date(Date.now() + proposal.deliveryDays * DAY_MS),
    });
  } catch (err) {
    await Proposal.updateOne({ _id: proposal._id, status: "accepted" }, { status: "pending" });
    await reopenProject();
    if (err.code === 11000) throw new ApiError(409, "This project already has an open contract");
    throw err;
  }

  // A private chat is created automatically as soon as the hire is confirmed.
  // This makes the Messages page useful immediately for both the client and freelancer.
  // The contract page also provides a manual Message button for older contracts.
  try {
    await ensureConversation(project.client, proposal.freelancer);
  } catch (error) {
    // Do not undo a successfully created contract because a chat insert failed.
    // The parties can still create the conversation from the contract page.
    console.error("Could not create conversation after proposal acceptance:", error.message);
  }

  // Everyone else who applied is told the position is filled.
  const others = await Proposal.find({ project: project._id, _id: { $ne: proposal._id }, status: "pending" })
    .select("_id freelancer").lean();
  if (others.length) {
    await Proposal.updateMany(
      { _id: { $in: others.map((o) => o._id) }, status: "pending" },
      { status: "rejected", isLive: false }
    );
  }

  await notifySafe(proposal.freelancer, {
    type: "proposal_accepted", title: "Proposal accepted!",
    message: `You were hired for "${project.title}"`, link: `/contracts/${contract._id}`,
  });
  await Promise.all(others.map((o) => notifySafe(o.freelancer, {
    type: "proposal_rejected", title: "Proposal not selected",
    message: `"${project.title}" was awarded to another freelancer`, link: `/proposals/${o._id}`,
  })));

  res.json({
    success: true, message: "Proposal accepted and contract created",
    data: { proposal: accepted, contract, project: claimedProject, rejectedCount: others.length },
  });
});
