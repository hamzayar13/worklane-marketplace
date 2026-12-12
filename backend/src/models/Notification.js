import mongoose from "mongoose";

export const NOTIFICATION_TYPES = [
  "proposal_received", "proposal_accepted", "proposal_rejected", "new_message",
  "contract_created", "project_status", "work_submitted", "work_approved",
  "payment", "review_received", "report_update", "system",
];

const schema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    type: { type: String, enum: NOTIFICATION_TYPES, required: true },
    title: { type: String, required: true, maxlength: 120 },
    message: { type: String, default: "", maxlength: 300 },
    link: { type: String, default: "" }, // frontend route to open when clicked
    isRead: { type: Boolean, default: false },
  },
  { timestamps: true }
);

schema.index({ user: 1, isRead: 1, createdAt: -1 });

export default mongoose.model("Notification", schema);
