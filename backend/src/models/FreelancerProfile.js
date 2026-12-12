import mongoose from "mongoose";

const schema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    headline: { type: String, trim: true, maxlength: 120, default: "" },
    bio: { type: String, trim: true, maxlength: 3000, default: "" },
    skills: { type: [String], default: [] },
    experienceLevel: { type: String, enum: ["entry", "intermediate", "expert"], default: "entry" },
    languages: { type: [String], default: [] },
    hourlyRate: { type: Number, min: 0, default: 0 },
    location: { type: String, trim: true, maxlength: 80, default: "" },
    availability: {
      type: String, enum: ["available", "part_time", "unavailable"], default: "available",
    },
    links: {
      website: { type: String, default: "" },
      github: { type: String, default: "" },
      linkedin: { type: String, default: "" },
      other: { type: String, default: "" },
    },
  },
  { timestamps: true }
);

schema.index({ skills: 1 });

export default mongoose.model("FreelancerProfile", schema);
