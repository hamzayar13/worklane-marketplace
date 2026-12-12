import Transaction from "../models/Transaction.js";

// Creates the SIMULATED payment record for a completed contract.
// Idempotent: the partial unique index { contract, type: "payment" } guarantees one record per
// contract, so calling this twice (retry, double-click, race) returns the same record.
// No money moves anywhere: Transaction.simulated is immutable and always true.
export async function ensurePaymentTransaction(contract) {
  const existing = await Transaction.findOne({ contract: contract._id, type: "payment" });
  if (existing) return { transaction: existing, created: false };
  try {
    const transaction = await Transaction.create({
      contract: contract._id,
      payer: contract.client,
      payee: contract.freelancer,
      amount: contract.price,
      type: "payment",
      status: "completed",
    });
    return { transaction, created: true };
  } catch (err) {
    if (err.code === 11000) {
      return { transaction: await Transaction.findOne({ contract: contract._id, type: "payment" }), created: false };
    }
    throw err;
  }
}
