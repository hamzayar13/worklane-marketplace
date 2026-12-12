import mongoose from "mongoose";

const schema = new mongoose.Schema(
  {
    reporter: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    targetType: { type: String, enum: ["user", "project"], required: true },
    target: { type: mongoose.Schema.Types.ObjectId, required: true },
    reason: {
      type: String,
      enum: ["spam", "inappropriate", "scam", "harassment", "other"],
      required: true,
    },
    details: { type: String, trim: true, maxlength: 1000, default: "" },
    status: { type: String, enum: ["pending", "actioned", "dismissed"], default: "pending" },
    resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    resolutionNote: { type: String, default: "" },
  },
  { timestamps: true }
);

schema.index({ status: 1, createdAt: -1 });

export default mongoose.model("Report", schema);
