import SavedProject from "../models/SavedProject.js";
import Project from "../models/Project.js";
import ApiError from "../utils/ApiError.js";
import asyncHandler from "../utils/asyncHandler.js";
import { parsePagination, pageInfo } from "../utils/pagination.js";

export const savedIds = asyncHandler(async (req, res) => {
  const rows = await SavedProject.find({ user: req.user._id }).select("project").lean();
  res.json({ success: true, data: rows.map((r) => r.project) });
});

export const listSaved = asyncHandler(async (req, res) => {
  const paging = parsePagination(req.query, { defaultLimit: 10 });
  const rows = await SavedProject.find({ user: req.user._id }).sort("-createdAt").select("project createdAt").lean();

  // Hide projects an admin removed, then page the remainder (keeps totals accurate).
  const alive = new Set((await Project.find({ _id: { $in: rows.map((r) => r.project) }, status: { $ne: "removed" } })
    .select("_id").lean()).map((p) => String(p._id)));
  const visible = rows.filter((r) => alive.has(String(r.project)));
  const pageRows = visible.slice(paging.skip, paging.skip + paging.limit);

  const projects = await Project.find({ _id: { $in: pageRows.map((r) => r.project) } })
    .populate("category", "name slug").populate("client", "fullName username avatar").lean();
  const byId = new Map(projects.map((p) => [String(p._id), p]));
  const data = pageRows.map((r) => ({ savedAt: r.createdAt, project: byId.get(String(r.project)) }));

  res.json({ success: true, data, pagination: pageInfo(paging, visible.length) });
});

// Idempotent: saving twice never creates a duplicate (unique index) and never errors.
export const saveProject = asyncHandler(async (req, res) => {
  const project = await Project.findById(req.params.projectId).select("status");
  if (!project || project.status === "removed") throw new ApiError(404, "Project not found");

  let created = false;
  try {
    const r = await SavedProject.updateOne(
      { user: req.user._id, project: project._id },
      { $setOnInsert: { user: req.user._id, project: project._id } },
      { upsert: true }
    );
    created = r.upsertedCount > 0;
  } catch (err) {
    if (err.code !== 11000) throw err; // two simultaneous saves: the other one won, which is fine
  }
  res.status(created ? 201 : 200).json({
    success: true, message: created ? "Project saved" : "Project was already saved",
    data: { projectId: project._id, saved: true, alreadySaved: !created },
  });
});

export const unsaveProject = asyncHandler(async (req, res) => {
  const r = await SavedProject.deleteOne({ user: req.user._id, project: req.params.projectId });
  res.json({
    success: true, message: r.deletedCount ? "Project removed from saved" : "Project was not saved",
    data: { projectId: req.params.projectId, saved: false },
  });
});
