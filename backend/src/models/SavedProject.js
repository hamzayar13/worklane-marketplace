import mongoose from "mongoose";

const schema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    project: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: true },
  },
  { timestamps: true }
);

schema.index({ user: 1, project: 1 }, { unique: true }); // no duplicate saves

export default mongoose.model("SavedProject", schema);
