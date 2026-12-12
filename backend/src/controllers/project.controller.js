import Project from "../models/Project.js";
import Category from "../models/Category.js";
import Proposal from "../models/Proposal.js";
import Contract from "../models/Contract.js";
import SavedProject from "../models/SavedProject.js";
import ClientProfile from "../models/ClientProfile.js";
import ApiError from "../utils/ApiError.js";
import asyncHandler from "../utils/asyncHandler.js";
import { parsePagination, pageInfo, escapeRegex } from "../utils/pagination.js";
import { getRating } from "../services/rating.js";

// The only fields a client may set. Anything else in the request body is ignored.
const EDITABLE = [
  "title", "description", "category", "skills", "budgetType", "budgetMin",
  "budgetMax", "experienceLevel", "duration", "deadline", "requirements",
];
const pick = (obj) => Object.fromEntries(EDITABLE.filter((k) => obj[k] !== undefined).map((k) => [k, obj[k]]));

const cleanSkills = (skills) => [...new Set(skills.map((s) => s.trim()).filter(Boolean))];

async function ownedProject(req) {
  const project = await Project.findById(req.params.id);
  if (!project || project.status === "removed") throw new ApiError(404, "Project not found");
  if (!project.client.equals(req.user._id)) throw new ApiError(403, "This is not your project");
  return project;
}

async function assertActiveCategory(id) {
  if (!(await Category.exists({ _id: id, isActive: true }))) {
    throw new ApiError(422, "That category does not exist");
  }
}

// ---------- public marketplace ----------
export const listProjects = asyncHandler(async (req, res) => {
  const { q, category, skills, minBudget, maxBudget, experienceLevel, budgetType, sort } = req.query;
  const filter = { status: "open" };

  // A freelancer should not keep seeing open listings they have already applied to.
  // Withdrawn proposals are no longer live and therefore allow the project to appear again.
  if (req.user?.role === "freelancer") {
    const appliedProjectIds = await Proposal.find({ freelancer: req.user._id, isLive: true }).distinct("project");
    if (appliedProjectIds.length) filter._id = { $nin: appliedProjectIds };
  }

  if (q) {
    const rx = new RegExp(escapeRegex(String(q).slice(0, 80)), "i");
    filter.$or = [{ title: rx }, { description: rx }, { skills: rx }];
  }
  if (category) filter.category = category;
  if (skills) {
    const list = String(skills).split(",").map((s) => s.trim()).filter(Boolean).slice(0, 10);
    if (list.length) filter.skills = { $in: list.map((s) => new RegExp(`^${escapeRegex(s)}$`, "i")) };
  }
  if (["entry", "intermediate", "expert"].includes(experienceLevel)) filter.experienceLevel = experienceLevel;
  if (["fixed", "hourly"].includes(budgetType)) filter.budgetType = budgetType;
  // Budget ranges overlap: project pays at least minBudget / starts at or below maxBudget.
  if (minBudget && !Number.isNaN(Number(minBudget))) filter.budgetMax = { $gte: Number(minBudget) };
  if (maxBudget && !Number.isNaN(Number(maxBudget))) filter.budgetMin = { $lte: Number(maxBudget) };

  const sorts = { newest: { createdAt: -1 }, budget_high: { budgetMax: -1 }, budget_low: { budgetMin: 1 } };
  const paging = parsePagination(req.query);

  const [projects, total] = await Promise.all([
    Project.find(filter).sort(sorts[sort] || sorts.newest).skip(paging.skip).limit(paging.limit)
      .populate("category", "name slug").populate("client", "fullName username avatar").lean(),
    Project.countDocuments(filter),
  ]);

  res.json({ success: true, data: projects, pagination: pageInfo(paging, total) });
});

export const getProject = asyncHandler(async (req, res) => {
  const project = await Project.findById(req.params.id)
    .populate("category", "name slug").populate("client", "fullName username avatar createdAt").lean();
  if (!project || project.status === "removed") throw new ApiError(404, "Project not found");

  const [clientProfile, rating] = await Promise.all([
    ClientProfile.findOne({ user: project.client._id }).select("companyName industry location website").lean(),
    getRating(project.client._id),
  ]);

  // Extra info only the logged-in viewer needs (tailors the Apply / Save buttons).
  const viewer = { isOwner: false, hasApplied: false, isSaved: false };
  if (req.user) {
    viewer.isOwner = project.client._id.equals(req.user._id);
    if (req.user.role === "freelancer") {
      const [applied, saved] = await Promise.all([
        Proposal.exists({ project: project._id, freelancer: req.user._id, isLive: true }),
        SavedProject.exists({ project: project._id, user: req.user._id }),
      ]);
      viewer.hasApplied = !!applied;
      viewer.isSaved = !!saved;
    }
  }

  res.json({ success: true, data: { project, client: { profile: clientProfile, rating }, viewer } });
});

// ---------- client: manage own projects ----------
export const createProject = asyncHandler(async (req, res) => {
  const data = pick(req.body);
  await assertActiveCategory(data.category);
  data.skills = cleanSkills(data.skills);
  const project = await Project.create({ ...data, client: req.user._id }); // owner = logged-in user, never from the body
  res.status(201).json({ success: true, message: "Project posted", data: project });
});

export const myProjects = asyncHandler(async (req, res) => {
  const filter = { client: req.user._id, status: { $ne: "removed" } };
  if (["open", "in_progress", "completed", "closed"].includes(req.query.status)) {
    filter.status = req.query.status;
  }
  const paging = parsePagination(req.query, { defaultLimit: 10 });
  const [projects, total] = await Promise.all([
    Project.find(filter).sort("-createdAt").skip(paging.skip).limit(paging.limit)
      .populate("category", "name slug").lean(),
    Project.countDocuments(filter),
  ]);
  res.json({ success: true, data: projects, pagination: pageInfo(paging, total) });
});

export const updateProject = asyncHandler(async (req, res) => {
  const project = await ownedProject(req);
  if (project.status !== "open") {
    throw new ApiError(409, "Only open projects can be edited. Reopen it first if it is closed.");
  }
  const data = pick(req.body);
  if (data.category) await assertActiveCategory(data.category);
  if (data.skills) data.skills = cleanSkills(data.skills);

  const min = data.budgetMin ?? project.budgetMin;
  const max = data.budgetMax ?? project.budgetMax;
  if (max < min) throw new ApiError(422, "Maximum budget cannot be lower than the minimum");

  project.set(data);
  await project.save();
  res.json({ success: true, message: "Project updated", data: project });
});

// Client can open/close a listing. in_progress and completed are set by the contract workflow only.
export const setProjectStatus = asyncHandler(async (req, res) => {
  const project = await ownedProject(req);
  if (["in_progress", "completed"].includes(project.status)) {
    throw new ApiError(409, "This project has a contract, so its status is managed by the contract");
  }
  project.status = req.body.status;
  await project.save();
  res.json({ success: true, message: `Project ${project.status}`, data: project });
});

export const deleteProject = asyncHandler(async (req, res) => {
  const project = await ownedProject(req);
  if (await Contract.exists({ project: project._id })) {
    throw new ApiError(409, "This project has a contract and cannot be deleted. Close it instead.");
  }
  await Promise.all([
    Proposal.deleteMany({ project: project._id }),
    SavedProject.deleteMany({ project: project._id }),
    project.deleteOne(),
  ]);
  res.json({ success: true, message: "Project deleted" });
});
