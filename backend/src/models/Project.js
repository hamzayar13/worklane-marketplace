import mongoose from "mongoose";

const schema = new mongoose.Schema(
  {
    client: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    title: { type: String, required: true, trim: true, minlength: 5, maxlength: 120 },
    description: { type: String, required: true, trim: true, minlength: 20, maxlength: 5000 },
    category: { type: mongoose.Schema.Types.ObjectId, ref: "Category", required: true },
    skills: { type: [String], default: [] },
    budgetType: { type: String, enum: ["fixed", "hourly"], required: true },
    budgetMin: { type: Number, required: true, min: 1 },
    budgetMax: { type: Number, required: true, min: 1 },
    experienceLevel: { type: String, enum: ["entry", "intermediate", "expert"], required: true },
    duration: {
      type: String,
      enum: ["lt_1_week", "1_4_weeks", "1_3_months", "3_6_months", "6_plus_months"],
      default: "1_4_weeks",
    },
    deadline: Date,
    requirements: { type: String, trim: true, maxlength: 2000, default: "" },
    status: {
      type: String,
      enum: ["open", "in_progress", "completed", "closed", "removed"],
      default: "open",
    },
    proposalsCount: { type: Number, default: 0, min: 0 },
    removedReason: { type: String, default: "" },
  },
  { timestamps: true }
);

schema.index({ status: 1, createdAt: -1 });
schema.index({ client: 1, createdAt: -1 });
schema.index({ category: 1, status: 1 });
schema.index({ skills: 1 });

export default mongoose.model("Project", schema);
