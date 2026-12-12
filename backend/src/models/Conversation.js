import mongoose from "mongoose";

const schema = new mongoose.Schema(
  {
    participants: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
      validate: (v) => v.length === 2,
    },
    // Sorted "idA_idB" so the same two people always share one conversation.
    pairKey: { type: String, required: true, unique: true },
    lastMessage: {
      body: { type: String, default: "" },
      sender: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
      at: Date,
    },
  },
  { timestamps: true }
);

schema.index({ participants: 1, updatedAt: -1 });

export default mongoose.model("Conversation", schema);
