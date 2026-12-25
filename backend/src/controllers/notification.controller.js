import Notification from "../models/Notification.js";
import ApiError from "../utils/ApiError.js";
import asyncHandler from "../utils/asyncHandler.js";
import { parsePagination, pageInfo } from "../utils/pagination.js";

export const listNotifications = asyncHandler(async (req, res) => {
  const filter = { user: req.user._id };
  if (["true", "false"].includes(String(req.query.isRead))) filter.isRead = req.query.isRead === "true";
  const paging = parsePagination(req.query, { defaultLimit: 20, maxLimit: 100 });
  const [items, total, unreadCount] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).skip(paging.skip).limit(paging.limit).lean(),
    Notification.countDocuments(filter),
    Notification.countDocuments({ user: req.user._id, isRead: false }),
  ]);
  res.json({ success: true, data: items, pagination: pageInfo(paging, total), unreadCount });
});

export const markNotificationRead = asyncHandler(async (req, res) => {
  const item = await Notification.findOneAndUpdate(
    { _id: req.params.id, user: req.user._id }, { $set: { isRead: true } }, { returnDocument: "after" }
  );
  if (!item) throw new ApiError(404, "Notification not found");
  res.json({ success: true, data: item });
});

export const markAllNotificationsRead = asyncHandler(async (req, res) => {
  const result = await Notification.updateMany({ user: req.user._id, isRead: false }, { $set: { isRead: true } });
  res.json({ success: true, data: { modifiedCount: result.modifiedCount } });
});
