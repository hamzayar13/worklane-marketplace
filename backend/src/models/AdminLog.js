import mongoose from "mongoose";

const schema = new mongoose.Schema(
  {
    admin: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    action: { type: String, required: true, maxlength: 80 },
    targetType: { type: String, default: "" },
    targetId: { type: mongoose.Schema.Types.ObjectId },
    details: { type: String, default: "", maxlength: 500 },
  },
  { timestamps: true }
);

schema.index({ createdAt: -1 });

export default mongoose.model("AdminLog", schema);
