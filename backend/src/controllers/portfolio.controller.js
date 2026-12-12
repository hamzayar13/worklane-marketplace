import PortfolioItem from "../models/PortfolioItem.js";
import User from "../models/User.js";
import ApiError from "../utils/ApiError.js";
import asyncHandler from "../utils/asyncHandler.js";
import { parsePagination, pageInfo } from "../utils/pagination.js";
import { publicPath, deleteUploadedFile } from "../middleware/upload.js";

const parseList = (value) => {
  const values = Array.isArray(value) ? value : value == null ? [] : [value];
  return [...new Set(values.flatMap((v) => String(v).split(",")).map((v) => v.trim()).filter(Boolean))];
};
const pick = (body) => ({
  ...(body.title !== undefined ? { title: body.title } : {}),
  ...(body.description !== undefined ? { description: body.description } : {}),
  ...(body.technologies !== undefined ? { technologies: parseList(body.technologies) } : {}),
  ...(body.link !== undefined ? { link: body.link } : {}),
});
const ownedItem = async (id, userId) => {
  const item = await PortfolioItem.findById(id);
  if (!item) throw new ApiError(404, "Portfolio item not found");
  if (!item.freelancer.equals(userId)) throw new ApiError(403, "This is not your portfolio item");
  return item;
};

export const listUserPortfolio = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.userId).select("_id role status").lean();
  if (!user || user.role !== "freelancer" || user.status !== "active") throw new ApiError(404, "Freelancer not found");
  const paging = parsePagination(req.query, { defaultLimit: 50, maxLimit: 100 });
  const [items, total] = await Promise.all([
    PortfolioItem.find({ freelancer: user._id }).sort({ createdAt: -1 }).skip(paging.skip).limit(paging.limit).lean(),
    PortfolioItem.countDocuments({ freelancer: user._id }),
  ]);
  res.json({ success: true, data: items, pagination: pageInfo(paging, total) });
});

export const createPortfolioItem = asyncHandler(async (req, res) => {
  const data = pick(req.body);
  const images = (req.files || []).map(publicPath);
  const item = await PortfolioItem.create({ ...data, freelancer: req.user._id, images });
  res.status(201).json({ success: true, message: "Portfolio item created", data: item });
});

export const updatePortfolioItem = asyncHandler(async (req, res) => {
  const item = await ownedItem(req.params.id, req.user._id);
  const data = pick(req.body);
  const additions = (req.files || []).map(publicPath);
  if (additions.length) data.images = [...item.images, ...additions].slice(0, 6);
  if (!Object.keys(data).length) throw new ApiError(422, "Nothing to update");
  item.set(data);
  await item.save();
  res.json({ success: true, message: "Portfolio item updated", data: item });
});

export const deletePortfolioItem = asyncHandler(async (req, res) => {
  const item = await ownedItem(req.params.id, req.user._id);
  await item.deleteOne();
  item.images.forEach(deleteUploadedFile);
  res.json({ success: true, message: "Portfolio item deleted" });
});
