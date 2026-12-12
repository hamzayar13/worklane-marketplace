import mongoose from "mongoose";

const schema = new mongoose.Schema(
  {
    project: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: true },
    proposal: { type: mongoose.Schema.Types.ObjectId, ref: "Proposal", required: true, unique: true },
    client: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    freelancer: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    price: { type: Number, required: true, min: 1 },
    deliveryDays: { type: Number, required: true, min: 1 },
    deadline: Date,
    status: {
      type: String, enum: ["active", "submitted", "completed", "cancelled"], default: "active",
    },
    // Snapshot of the LATEST submission only. Full history lives in the WorkSubmission collection.
    submission: {
      message: { type: String, default: "" },
      attachment: { type: String, default: "" },
      submittedAt: Date,
    },
    completedAt: Date,
    // Number of work submissions made so far. Incremented atomically; doubles as the round number.
    submissionsCount: { type: Number, default: 0, min: 0 },
    cancelledBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    cancelReason: { type: String, default: "", maxlength: 500 },
    cancelledAt: Date,
    // true while the contract is still running (active/submitted). One open contract per project.
    isOpen: { type: Boolean, default: true },
  },
  { timestamps: true }
);

schema.pre("save", function () {
  this.isOpen = ["active", "submitted"].includes(this.status);
});

schema.index({ project: 1 }, { unique: true, partialFilterExpression: { isOpen: true } });

export default mongoose.model("Contract", schema);
