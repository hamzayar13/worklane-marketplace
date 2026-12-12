import mongoose from "mongoose";

const schema = new mongoose.Schema(
  {
    contract: { type: mongoose.Schema.Types.ObjectId, ref: "Contract", required: true },
    reviewer: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    reviewee: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    rating: { type: Number, required: true, min: 1, max: 5 },
    comment: { type: String, trim: true, maxlength: 1500, default: "" },
  },
  { timestamps: true }
);

schema.index({ contract: 1, reviewer: 1 }, { unique: true }); // one review per person per contract

export default mongoose.model("Review", schema);
