import mongoose from "mongoose";

const schema = new mongoose.Schema(
  {
    project: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: true, index: true },
    freelancer: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    coverLetter: { type: String, required: true, trim: true, minlength: 30, maxlength: 3000 },
    price: { type: Number, required: true, min: 1 },
    deliveryDays: { type: Number, required: true, min: 1, max: 730 },
    experience: { type: String, trim: true, maxlength: 1500, default: "" },
    attachment: { type: String, default: "" },
    status: {
      type: String, enum: ["pending", "accepted", "rejected", "withdrawn"], default: "pending",
    },
    // true while pending/accepted. Used by the unique index below so a freelancer
    // cannot hold two live proposals on the same project, but can re-apply after withdrawing.
    isLive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

schema.pre("save", function () {
  this.isLive = ["pending", "accepted"].includes(this.status);
});

schema.index(
  { project: 1, freelancer: 1 },
  { unique: true, partialFilterExpression: { isLive: true } }
);

export default mongoose.model("Proposal", schema);
