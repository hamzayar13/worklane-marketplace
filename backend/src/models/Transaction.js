import mongoose from "mongoose";
import crypto from "node:crypto";

const makeReference = () =>
  `SIM-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;

const schema = new mongoose.Schema(
  {
    contract: { type: mongoose.Schema.Types.ObjectId, ref: "Contract", required: true, index: true },
    payer: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    payee: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    amount: { type: Number, required: true, min: 0 },
    type: { type: String, enum: ["payment", "refund"], default: "payment" },
    status: {
      type: String, enum: ["pending", "completed", "refunded", "failed"], default: "pending",
    },
    reference: { type: String, unique: true, default: makeReference },
    simulated: { type: Boolean, default: true, immutable: true }, // always a demo payment
  },
  { timestamps: true }
);

// At most one "payment" per contract: prevents duplicate records even under concurrent requests.
schema.index({ contract: 1, type: 1 }, { unique: true, partialFilterExpression: { type: "payment" } });
schema.index({ payer: 1, createdAt: -1 });
schema.index({ payee: 1, createdAt: -1 });

export default mongoose.model("Transaction", schema);
