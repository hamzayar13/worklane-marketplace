import mongoose from "mongoose";
import Review from "../models/Review.js";

const toId = (id) => new mongoose.Types.ObjectId(String(id));
const round1 = (n) => Math.round(n * 10) / 10;

// Average rating is always calculated from the reviews collection, never stored.
export async function getRating(userId) {
  const [row] = await Review.aggregate([
    { $match: { reviewee: toId(userId) } },
    { $group: { _id: null, average: { $avg: "$rating" }, count: { $sum: 1 } } },
  ]);
  return { average: row ? round1(row.average) : 0, count: row?.count || 0 };
}

// Many users in ONE query. Returns a Map(userIdString -> { average, count }).
export async function getRatings(userIds) {
  const ids = [...new Set(userIds.map(String))];
  const map = new Map(ids.map((id) => [id, { average: 0, count: 0 }]));
  if (!ids.length) return map;
  const rows = await Review.aggregate([
    { $match: { reviewee: { $in: ids.map(toId) } } },
    { $group: { _id: "$reviewee", average: { $avg: "$rating" }, count: { $sum: 1 } } },
  ]);
  for (const r of rows) map.set(String(r._id), { average: round1(r.average), count: r.count });
  return map;
}

// Average + count + how many reviews gave 1..5 stars.
export async function getRatingSummary(userId) {
  const rows = await Review.aggregate([
    { $match: { reviewee: toId(userId) } },
    { $group: { _id: "$rating", count: { $sum: 1 } } },
  ]);
  const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let total = 0;
  let sum = 0;
  for (const r of rows) {
    const star = Math.round(r._id);
    if (distribution[star] !== undefined) distribution[star] += r.count;
    total += r.count;
    sum += r._id * r.count;
  }
  return { average: total ? round1(sum / total) : 0, count: total, distribution };
}
