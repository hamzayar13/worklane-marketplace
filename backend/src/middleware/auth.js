import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import User from "../models/User.js";
import ApiError from "../utils/ApiError.js";
import asyncHandler from "../utils/asyncHandler.js";

function readToken(req) {
  if (req.cookies?.token) return req.cookies.token;
  const header = req.headers.authorization;
  return header?.startsWith("Bearer ") ? header.slice(7) : null;
}

async function userFromToken(token) {
  let payload;
  try {
    payload = jwt.verify(token, env.jwtSecret);
  } catch {
    throw new ApiError(401, "Your session has expired. Please log in again.");
  }
  const user = await User.findById(payload.id);
  if (!user) throw new ApiError(401, "Account no longer exists");
  if (user.status !== "active") {
    throw new ApiError(403, "Your account has been suspended. Contact support.");
  }
  return user;
}

// Must be logged in.
export const protect = asyncHandler(async (req, _res, next) => {
  const token = readToken(req);
  if (!token) throw new ApiError(401, "Please log in to continue");
  req.user = await userFromToken(token);
  next();
});

// Logged-in if possible, anonymous otherwise (public pages that tailor output for users).
export const optionalAuth = asyncHandler(async (req, _res, next) => {
  const token = readToken(req);
  if (token) {
    try {
      req.user = await userFromToken(token);
    } catch {
      req.user = undefined;
    }
  }
  next();
});

// Role check. Always runs after protect, and always on the server.
export const authorize =
  (...roles) =>
  (req, _res, next) =>
    roles.includes(req.user?.role)
      ? next()
      : next(new ApiError(403, "You do not have permission to do that"));
