import mongoose from "mongoose";

// One document per delivery attempt, so the full revision history is preserved.
const schema = new mongoose.Schema(
  {
    contract: { type: mongoose.Schema.Types.ObjectId, ref: "Contract", required: true },
    freelancer: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    round: { type: Number, required: true, min: 1 }, // 1 = first delivery, 2 = after first revision, ...
    message: { type: String, required: true, trim: true, minlength: 10, maxlength: 3000 },
    attachment: { type: String, default: "" },
    status: {
      type: String, enum: ["pending", "approved", "revision_requested"], default: "pending",
    },
    feedback: { type: String, trim: true, maxlength: 2000, default: "" }, // client's note on approve / revision
    reviewedAt: Date,
  },
  { timestamps: true }
);

schema.index({ contract: 1, round: 1 }, { unique: true });

export default mongoose.model("WorkSubmission", schema);
