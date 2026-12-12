import mongoose from "mongoose";

const schema = new mongoose.Schema(
  {
    freelancer: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 100 },
    description: { type: String, trim: true, maxlength: 2000, default: "" },
    technologies: { type: [String], default: [] },
    images: { type: [String], default: [] },
    link: { type: String, trim: true, default: "" },
  },
  { timestamps: true }
);

export default mongoose.model("PortfolioItem", schema);
