import Conversation from "../models/Conversation.js";

/**
 * Return the one-to-one conversation shared by two users, creating it if needed.
 * The sorted pair key plus the unique index prevents duplicate threads when both
 * participants click Message at nearly the same time.
 */
export async function ensureConversation(firstUserId, secondUserId) {
  const participants = [String(firstUserId), String(secondUserId)].sort();

  if (!participants[0] || !participants[1] || participants[0] === participants[1]) {
    throw new TypeError("A conversation requires two different users.");
  }

  const pairKey = participants.join("_");

  try {
    return await Conversation.findOneAndUpdate(
      { pairKey },
      { $setOnInsert: { pairKey, participants } },
      { returnDocument: "after", upsert: true, setDefaultsOnInsert: true }
    );
  } catch (error) {
    // Another request may have inserted the same unique pairKey concurrently.
    if (error?.code !== 11000) throw error;
    const existing = await Conversation.findOne({ pairKey });
    if (!existing) throw error;
    return existing;
  }
}

export function conversationPairKey(firstUserId, secondUserId) {
  return [String(firstUserId), String(secondUserId)].sort().join("_");
}
