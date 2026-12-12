import mongoose from "mongoose";
import User from "../models/User.js";
import Project from "../models/Project.js";
import Contract from "../models/Contract.js";
import Transaction from "../models/Transaction.js";
import AdminLog from "../models/AdminLog.js";
import ApiError from "../utils/ApiError.js";
import asyncHandler from "../utils/asyncHandler.js";
import { parsePagination, pageInfo, escapeRegex } from "../utils/pagination.js";

const logAction = (admin, action, targetType, targetId, details = "") =>
  AdminLog.create({ admin, action, targetType, targetId, details });

export const getAdminStats = asyncHandler(async (_req, res) => {
  const [userGroups, projectGroups, contractGroups, transactionStats] = await Promise.all([
    User.aggregate([{ $group: { _id: { role: "$role", status: "$status" }, count: { $sum: 1 } } }]),
    Project.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
    Contract.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
    Transaction.aggregate([
      { $match: { type: "payment", status: "completed" } },
      { $group: { _id: null, count: { $sum: 1 }, totalAmount: { $sum: "$amount" } } },
    ]),
  ]);
  const users = { total: 0, clients: 0, freelancers: 0, suspended: 0 };
  for (const row of userGroups) {
    users.total += row.count;
    if (row._id.role === "client") users.clients += row.count;
    if (row._id.role === "freelancer") users.freelancers += row.count;
    if (row._id.status === "suspended") users.suspended += row.count;
  }
  const projects = { total: 0, open: 0, in_progress: 0, completed: 0, closed: 0, removed: 0 };
  for (const row of projectGroups) { projects[row._id] = row.count; projects.total += row.count; }
  const contracts = { total: 0, active: 0, completed: 0 };
  for (const row of contractGroups) { if (row._id === "active" || row._id === "submitted") contracts.active += row.count; if (row._id === "completed") contracts.completed += row.count; contracts.total += row.count; }
  const transactions = transactionStats[0] || { count: 0, totalAmount: 0 };
  res.json({ success: true, data: { users, projects, contracts, transactions } });
});

export const listAdminUsers = asyncHandler(async (req, res) => {
  const filter = {};
  if (["client", "freelancer", "admin"].includes(req.query.role)) filter.role = req.query.role;
  if (["active", "suspended"].includes(req.query.status)) filter.status = req.query.status;
  if (req.query.q) {
    const rx = new RegExp(escapeRegex(String(req.query.q).slice(0, 80)), "i");
    filter.$or = [{ fullName: rx }, { username: rx }, { email: rx }];
  }
  const paging = parsePagination(req.query, { defaultLimit: 15, maxLimit: 100 });
  const [items, total] = await Promise.all([
    User.find(filter).select("fullName username email avatar role status suspendedReason createdAt lastLoginAt").sort({ createdAt: -1 }).skip(paging.skip).limit(paging.limit).lean(),
    User.countDocuments(filter),
  ]);
  res.json({ success: true, data: items, pagination: pageInfo(paging, total) });
});

export const setAdminUserStatus = asyncHandler(async (req, res) => {
  const { status, reason = "" } = req.body;
  if (!["active", "suspended"].includes(status)) throw new ApiError(422, "Status must be active or suspended");
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(400, "Invalid user id");
  const target = await User.findById(req.params.id);
  if (!target) throw new ApiError(404, "User not found");
  if (target.role === "admin" || target._id.equals(req.user._id)) throw new ApiError(403, "Administrator accounts cannot be moderated here");
  if (status === "suspended" && !String(reason).trim()) throw new ApiError(422, "A reason is required when suspending an account");
  target.status = status;
  target.suspendedReason = status === "suspended" ? String(reason).trim().slice(0, 500) : "";
  await target.save();
  await logAction(req.user._id, status === "suspended" ? "user.suspended" : "user.reactivated", "user", target._id, target.suspendedReason);
  res.json({ success: true, data: target });
});

export const listAdminProjects = asyncHandler(async (req, res) => {
  const filter = {};
  if (["open", "in_progress", "completed", "closed", "removed"].includes(req.query.status)) filter.status = req.query.status;
  if (req.query.q) filter.title = new RegExp(escapeRegex(String(req.query.q).slice(0, 100)), "i");
  const paging = parsePagination(req.query, { defaultLimit: 15, maxLimit: 100 });
  const [items, total] = await Promise.all([
    Project.find(filter).sort({ createdAt: -1 }).skip(paging.skip).limit(paging.limit)
      .populate("client", "fullName username").populate("category", "name").lean(),
    Project.countDocuments(filter),
  ]);
  res.json({ success: true, data: items, pagination: pageInfo(paging, total) });
});

export const setAdminProjectStatus = asyncHandler(async (req, res) => {
  const { status, reason = "" } = req.body;
  if (status !== "removed") throw new ApiError(422, "Admin moderation can only remove a project");
  const project = await Project.findById(req.params.id);
  if (!project) throw new ApiError(404, "Project not found");
  if (project.status === "removed") throw new ApiError(409, "Project has already been removed");
  project.status = "removed";
  project.removedReason = String(reason).trim().slice(0, 500);
  await project.save();
  await logAction(req.user._id, "project.removed", "project", project._id, project.removedReason);
  res.json({ success: true, data: project });
});

export const listAdminLogs = asyncHandler(async (req, res) => {
  const paging = parsePagination(req.query, { defaultLimit: 20, maxLimit: 100 });
  const [items, total] = await Promise.all([
    AdminLog.find().sort({ createdAt: -1 }).skip(paging.skip).limit(paging.limit)
      .populate("admin", "fullName username").lean(),
    AdminLog.countDocuments(),
  ]);
  res.json({ success: true, data: items, pagination: pageInfo(paging, total) });
});
