import Category from "../models/Category.js";
import asyncHandler from "../utils/asyncHandler.js";

export const listCategories = asyncHandler(async (_req, res) => {
  const categories = await Category.find({ isActive: true }).sort("name");
  res.json({ success: true, data: categories });
});
