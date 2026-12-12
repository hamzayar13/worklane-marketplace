import mongoose from "mongoose";
import Conversation from "../models/Conversation.js";
import Message from "../models/Message.js";
import User from "../models/User.js";
import Contract from "../models/Contract.js";
import ApiError from "../utils/ApiError.js";
import asyncHandler from "../utils/asyncHandler.js";
import { parsePagination, pageInfo } from "../utils/pagination.js";
import { emitToUser } from "../sockets/index.js";
import { notifySafe } from "../services/notify.js";
import { ensureConversation } from "../services/conversation.js";

const USER_FIELDS = "fullName username avatar role status";
const conversationFor = (id, userId) =>
  Conversation.findOne({ _id: id, participants: userId });

/**
 * Backfill one-to-one conversations for contracts that existed before chat was
 * enabled. This also means the inbox is repaired automatically when either party
 * opens Messages for the first time after upgrading the application.
 */
async function backfillContractConversations(userId) {
  const contracts = await Contract.find({
    $or: [{ client: userId }, { freelancer: userId }],
  })
    .select("client freelancer")
    .lean();

  const pairs = new Map();
  for (const contract of contracts) {
    const clientId = contract.client?._id || contract.client;
    const freelancerId = contract.freelancer?._id || contract.freelancer;
    if (!clientId || !freelancerId || String(clientId) === String(freelancerId)) continue;
    const key = [String(clientId), String(freelancerId)].sort().join("_");
    pairs.set(key, [clientId, freelancerId]);
  }

  // Do not let one malformed historical contract prevent the rest of the inbox
  // from loading. Errors are logged and the user can still access existing chats.
  const results = await Promise.allSettled(
    [...pairs.values()].map(([clientId, freelancerId]) =>
      ensureConversation(clientId, freelancerId)
    )
  );

  for (const result of results) {
    if (result.status === "rejected") {
      console.error("Conversation backfill failed:", result.reason?.message || result.reason);
    }
  }
}

export const listConversations = asyncHandler(async (req, res) => {
  await backfillContractConversations(req.user._id);

  const paging = parsePagination(req.query, {
    defaultLimit: 30,
    maxLimit: 100,
  });

  const [items, total] = await Promise.all([
    Conversation.find({ participants: req.user._id })
      .sort({ updatedAt: -1 })
      .skip(paging.skip)
      .limit(paging.limit)
      .populate("participants", USER_FIELDS)
      .lean(),
    Conversation.countDocuments({ participants: req.user._id }),
  ]);

  res.json({
    success: true,
    data: items,
    pagination: pageInfo(paging, total),
  });
});

export const startConversation = asyncHandler(async (req, res) => {
  const { userId } = req.body;

  if (!mongoose.isValidObjectId(userId)) {
    throw new ApiError(422, "A valid userId is required");
  }

  if (String(userId) === String(req.user._id)) {
    throw new ApiError(422, "You cannot start a conversation with yourself");
  }

  const other = await User.findById(userId).select("_id role status");
  if (
    !other ||
    other.status !== "active" ||
    !["client", "freelancer"].includes(other.role)
  ) {
    throw new ApiError(404, "That user is not available for messaging");
  }

  const conversation = await ensureConversation(req.user._id, other._id);
  await conversation.populate("participants", USER_FIELDS);

  res.status(200).json({
    success: true,
    data: conversation,
  });
});

export const listMessages = asyncHandler(async (req, res) => {
  const conversation = await conversationFor(req.params.id, req.user._id);
  if (!conversation) throw new ApiError(404, "Conversation not found");

  const paging = parsePagination(req.query, {
    defaultLimit: 50,
    maxLimit: 100,
  });

  const [newestFirst, total] = await Promise.all([
    Message.find({ conversation: conversation._id })
      .sort({ createdAt: -1 })
      .skip(paging.skip)
      .limit(paging.limit)
      .populate("sender", USER_FIELDS)
      .lean(),
    Message.countDocuments({ conversation: conversation._id }),
  ]);

  res.json({
    success: true,
    data: newestFirst.reverse(),
    pagination: pageInfo(paging, total),
  });
});

export const sendMessage = asyncHandler(async (req, res) => {
  const body = String(req.body.body || "").trim();
  if (!body || body.length > 4000) {
    throw new ApiError(422, "Message must contain 1 to 4000 characters");
  }

  const conversation = await conversationFor(req.params.id, req.user._id);
  if (!conversation) throw new ApiError(404, "Conversation not found");

  const otherId = conversation.participants.find(
    (id) => String(id) !== String(req.user._id)
  );

  if (!otherId) {
    throw new ApiError(409, "This conversation does not have a valid second participant");
  }

  const message = await Message.create({
    conversation: conversation._id,
    sender: req.user._id,
    body,
    readBy: [req.user._id],
  });

  conversation.lastMessage = {
    body,
    sender: req.user._id,
    at: message.createdAt,
  };
  conversation.updatedAt = new Date();
  await conversation.save();
  await message.populate("sender", USER_FIELDS);

  const event = {
    conversationId: String(conversation._id),
    message,
  };

  emitToUser(otherId, "message:new", event);
  emitToUser(req.user._id, "message:new", event);

  await notifySafe(otherId, {
    type: "new_message",
    title: "New message",
    message: `${req.user.fullName}: ${body.slice(0, 100)}`,
    link: `/messages/${conversation._id}`,
  });

  res.status(201).json({
    success: true,
    message: "Message sent",
    data: message,
  });
});

export const markConversationRead = asyncHandler(async (req, res) => {
  const conversation = await conversationFor(req.params.id, req.user._id);
  if (!conversation) throw new ApiError(404, "Conversation not found");

  const result = await Message.updateMany(
    {
      conversation: conversation._id,
      sender: { $ne: req.user._id },
      readBy: { $ne: req.user._id },
    },
    { $addToSet: { readBy: req.user._id } }
  );

  res.json({
    success: true,
    data: { modifiedCount: result.modifiedCount },
  });
});
