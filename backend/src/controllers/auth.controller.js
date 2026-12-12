import User from "../models/User.js";
import FreelancerProfile from "../models/FreelancerProfile.js";
import ClientProfile from "../models/ClientProfile.js";
import ApiError from "../utils/ApiError.js";
import asyncHandler from "../utils/asyncHandler.js";
import { signToken, setAuthCookie, clearAuthCookie } from "../utils/token.js";
import {
  createVerificationCode,
  hashVerificationCode,
  matchesVerificationCode,
  sendVerificationEmail,
  verificationExpiry,
} from "../services/verification.js";

const profileModelFor = (role) =>
  role === "freelancer"
    ? FreelancerProfile
    : role === "client"
      ? ClientProfile
      : null;

export const register = asyncHandler(async (req, res) => {
  const { fullName, username, email, password, role } = req.body;
  const normalizedEmail = email.toLowerCase();

  const taken = await User.findOne({
    $or: [{ email: normalizedEmail }, { username }],
  }).select("email username");
  if (taken) {
    const message = taken.email === normalizedEmail
      ? "Email is already registered"
      : "Username is already taken";
    throw new ApiError(409, message);
  }

  const emailCode = createVerificationCode();
  const user = await User.create({
    fullName,
    username,
    email: normalizedEmail,
    password,
    role,
    emailVerified: false,
    verificationAttempts: 0,
  });

  const Profile = profileModelFor(role);
  try {
    await Profile.create({ user: user._id });
    user.emailVerificationCodeHash = hashVerificationCode(user._id, emailCode);
    user.emailVerificationExpiresAt = verificationExpiry();
    await user.save();
    await sendVerificationEmail(user.email, emailCode);
  } catch (error) {
    await Promise.allSettled([
      Profile.deleteOne({ user: user._id }),
      User.deleteOne({ _id: user._id }),
    ]);
    throw error;
  }

  res.status(201).json({
    success: true,
    message: "A verification code has been sent to your email",
    data: { email: user.email },
  });
});

export const verifyAccount = asyncHandler(async (req, res) => {
  const email = req.body.email.toLowerCase();
  const user = await User.findOne({ email }).select(
    "+emailVerificationCodeHash +emailVerificationExpiresAt +verificationAttempts",
  );

  if (!user || user.emailVerified) {
    throw new ApiError(400, "The verification request is invalid or the account is already verified");
  }
  if (user.verificationAttempts >= 5) {
    throw new ApiError(429, "Too many incorrect codes. Request a new code to continue.");
  }
  if (!user.emailVerificationExpiresAt || user.emailVerificationExpiresAt.getTime() < Date.now()) {
    throw new ApiError(400, "Your verification code has expired. Request a new code to continue.");
  }

  const emailMatches = matchesVerificationCode(
    user._id,
    req.body.emailCode,
    user.emailVerificationCodeHash,
  );

  if (!emailMatches) {
    user.verificationAttempts += 1;
    await user.save();
    if (user.verificationAttempts >= 5) {
      throw new ApiError(429, "Too many incorrect codes. Request a new code to continue.");
    }
    throw new ApiError(400, "The email verification code is incorrect");
  }

  user.emailVerified = true;
  user.emailVerificationCodeHash = undefined;
  user.emailVerificationExpiresAt = undefined;
  user.verificationAttempts = 0;
  await user.save();

  const Model = profileModelFor(user.role);
  const profile = Model ? await Model.findOne({ user: user._id }) : null;
  setAuthCookie(res, signToken(user._id));
  res.json({
    success: true,
    message: "Email verified successfully",
    data: { user, profile },
  });
});

export const resendVerification = asyncHandler(async (req, res) => {
  const email = req.body.email.toLowerCase();
  const user = await User.findOne({ email }).select(
    "+emailVerificationCodeHash +emailVerificationExpiresAt +verificationAttempts",
  );

  if (!user || user.emailVerified) {
    return res.json({
      success: true,
      message: "If the account needs verification, a new code has been sent",
    });
  }

  const emailCode = createVerificationCode();
  user.emailVerificationCodeHash = hashVerificationCode(user._id, emailCode);
  user.emailVerificationExpiresAt = verificationExpiry();
  user.verificationAttempts = 0;
  await user.save();
  await sendVerificationEmail(user.email, emailCode);

  res.json({ success: true, message: "A new email verification code has been sent" });
});

export const login = asyncHandler(async (req, res) => {
  const identifier = req.body.identifier.toLowerCase();
  const user = await User.findOne({
    $or: [{ email: identifier }, { username: identifier }],
  }).select("+password");

  // Use the same message for an unknown user and a wrong password.
  if (!user || !(await user.comparePassword(req.body.password))) {
    throw new ApiError(401, "Invalid email/username or password");
  }
  if (!user.emailVerified) {
    throw new ApiError(403, "Verify your email address before logging in");
  }
  if (user.status !== "active") {
    throw new ApiError(
      403,
      "Your account has been suspended. Contact support.",
    );
  }

  user.lastLoginAt = new Date();
  await user.save();

  setAuthCookie(res, signToken(user._id));
  res.json({ success: true, message: "Logged in", data: { user } });
});

export const logout = asyncHandler(async (_req, res) => {
  clearAuthCookie(res);
  res.json({ success: true, message: "Logged out" });
});

// Called by the frontend on each page refresh to restore the session.
export const me = asyncHandler(async (req, res) => {
  const Model = profileModelFor(req.user.role);
  const profile = Model ? await Model.findOne({ user: req.user._id }) : null;
  res.json({ success: true, data: { user: req.user, profile } });
});
