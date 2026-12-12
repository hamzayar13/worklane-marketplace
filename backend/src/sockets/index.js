import { Server } from "socket.io";
import jwt from "jsonwebtoken";
import { parse } from "cookie";
import { env } from "../config/env.js";
import User from "../models/User.js";

let io = null;

export function initSocket(httpServer) {
  io = new Server(httpServer, {
    cors: { origin: env.clientUrl, credentials: true },
  });

  // Authenticate every socket using the same httpOnly cookie as the REST API.
  io.use(async (socket, next) => {
    try {
      const cookies = parse(socket.handshake.headers.cookie || "");
      const payload = jwt.verify(cookies.token, env.jwtSecret);
      const user = await User.findById(payload.id).select("_id status");
      if (!user || user.status !== "active") return next(new Error("unauthorized"));
      socket.userId = String(user._id);
      next();
    } catch {
      next(new Error("unauthorized"));
    }
  });

  io.on("connection", (socket) => {
    socket.join(`user:${socket.userId}`); // private room for this user
  });

  return io;
}

export const getIO = () => io;

// Safe to call from anywhere: does nothing if sockets are not running (e.g. in tests).
export function emitToUser(userId, event, payload) {
  if (io) io.to(`user:${userId}`).emit(event, payload);
}
