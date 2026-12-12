import Notification from "../models/Notification.js";
import { emitToUser } from "../sockets/index.js";

// Saves a notification in MongoDB and pushes it live to the user if they are online.
export async function notify(userId, { type, title, message = "", link = "" }) {
  const notification = await Notification.create({ user: userId, type, title, message, link });
  emitToUser(userId, "notification:new", notification);
  return notification;
}

// Same as notify(), but a failure is logged and swallowed. Use this inside business workflows:
// a notification problem must never undo or fail a proposal/contract/payment action.
export async function notifySafe(userId, payload) {
  try {
    return await notify(userId, payload);
  } catch (err) {
    console.error("Notification failed:", err.message);
    return null;
  }
}
