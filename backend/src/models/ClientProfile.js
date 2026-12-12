import mongoose from "mongoose";

const schema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    companyName: { type: String, trim: true, maxlength: 100, default: "" },
    description: { type: String, trim: true, maxlength: 3000, default: "" },
    location: { type: String, trim: true, maxlength: 80, default: "" },
    industry: { type: String, trim: true, maxlength: 80, default: "" },
    website: { type: String, trim: true, default: "" },
  },
  { timestamps: true }
);

export default mongoose.model("ClientProfile", schema);
