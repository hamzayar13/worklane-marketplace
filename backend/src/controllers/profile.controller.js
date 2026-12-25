import User from "../models/User.js";
import FreelancerProfile from "../models/FreelancerProfile.js";
import ClientProfile from "../models/ClientProfile.js";
import ApiError from "../utils/ApiError.js";
import asyncHandler from "../utils/asyncHandler.js";

const profileModelFor = (role) => role === "freelancer" ? FreelancerProfile : role === "client" ? ClientProfile : null;
const FREELANCER_FIELDS = ["headline", "bio", "skills", "experienceLevel", "languages", "hourlyRate", "location", "availability", "links"];
const CLIENT_FIELDS = ["companyName", "description", "location", "industry", "website"];
const pick = (source, keys) => Object.fromEntries(keys.filter((key) => source[key] !== undefined).map((key) => [key, source[key]]));
const list = (value) => Array.isArray(value) ? value : typeof value === "string" ? value.split(",") : [];

export const getPublicProfile = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.userId).select("fullName username avatar role createdAt status").lean();
  if (!user || user.status !== "active") throw new ApiError(404, "Profile not found");
  const Model = profileModelFor(user.role);
  const profile = Model ? await Model.findOne({ user: user._id }).lean() : null;
  if (profile) delete profile._id; // profile data is presented separately; omit internal metadata
  res.json({ success: true, data: { user, profile } });
});

export const updateMyProfile = asyncHandler(async (req, res) => {
  const Model = profileModelFor(req.user.role);
  if (!Model) throw new ApiError(403, "Administrator profiles cannot be edited here");
  const fields = req.user.role === "freelancer" ? FREELANCER_FIELDS : CLIENT_FIELDS;
  const data = pick(req.body, fields);
  if (req.user.role === "freelancer") {
    if (data.skills !== undefined) data.skills = [...new Set(list(data.skills).map((s) => String(s).trim()).filter(Boolean))];
    if (data.languages !== undefined) data.languages = [...new Set(list(data.languages).map((s) => String(s).trim()).filter(Boolean))];
  }
  if (!Object.keys(data).length) throw new ApiError(422, "Add at least one profile field to update");
  const profile = await Model.findOneAndUpdate(
    { user: req.user._id },
    { $set: data, $setOnInsert: { user: req.user._id } },
    { returnDocument: "after", upsert: true, runValidators: true, setDefaultsOnInsert: true }
  );
  res.json({ success: true, message: "Profile updated", data: { user: req.user, profile } });
});
