// Usage:  npm run seed          -> admin account + categories
//         npm run seed:demo     -> also demo client, freelancer and sample projects
import mongoose from "mongoose";
import { env } from "../config/env.js";
import { connectDB } from "../config/db.js";
import User from "../models/User.js";
import Category from "../models/Category.js";
import Project from "../models/Project.js";
import ClientProfile from "../models/ClientProfile.js";
import FreelancerProfile from "../models/FreelancerProfile.js";

const CATEGORIES = [
  ["Web Development", "Websites, web apps and APIs"],
  ["Mobile Development", "iOS, Android and cross-platform apps"],
  ["UI/UX Design", "Interfaces, prototypes and design systems"],
  ["Graphic Design", "Logos, branding and illustration"],
  ["Writing & Translation", "Articles, copywriting and translation"],
  ["Digital Marketing", "SEO, social media and advertising"],
  ["Data Science & AI", "Analysis, machine learning and automation"],
  ["Video & Animation", "Editing, motion graphics and explainers"],
];
const slugify = (s) => s.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

async function seedAdmin() {
  const { ADMIN_FULL_NAME, ADMIN_USERNAME, ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
  if (!ADMIN_EMAIL || !ADMIN_PASSWORD || !ADMIN_USERNAME) {
    throw new Error("Set ADMIN_USERNAME, ADMIN_EMAIL and ADMIN_PASSWORD in .env first");
  }
  const email = ADMIN_EMAIL.toLowerCase();
  const username = ADMIN_USERNAME.toLowerCase();
  const conflictingUsername = await User.findOne({ username, email: { $ne: email } }).select("_id role email");
  if (conflictingUsername) throw new Error(`ADMIN_USERNAME is already used by ${conflictingUsername.email}`);
  let admin = await User.findOne({ email });
  if (admin && admin.role !== "admin") throw new Error(`ADMIN_EMAIL belongs to a non-admin account: ${email}`);
  if (!admin) admin = new User({ fullName: ADMIN_FULL_NAME || "Platform Admin", username, email, password: ADMIN_PASSWORD, role: "admin" });
  else {
    admin.fullName = ADMIN_FULL_NAME || "Platform Admin";
    admin.username = username;
    admin.password = ADMIN_PASSWORD; // save hook hashes the configured password; re-running seed repairs forgotten/mismatched credentials
    admin.status = "active";
    admin.suspendedReason = "";
  }
  await admin.save();
  console.log(`Admin credentials ready: ${email} (password taken from backend/.env)`);
}

async function seedCategories() {
  for (const [name, description] of CATEGORIES) {
    await Category.updateOne({ slug: slugify(name) }, { $setOnInsert: { name, description } }, { upsert: true });
  }
  console.log(`Categories ready (${CATEGORIES.length})`);
}

async function seedDemo() {
  const password = "Demo@12345";
  const make = async (fullName, username, email, role, Profile, profileData) => {
    let user = await User.findOne({ email });
    if (!user) {
      user = await User.create({ fullName, username, email, password, role });
      await Profile.create({ user: user._id, ...profileData });
    }
    return user;
  };
  const client = await make("Demo Client", "demo_client", "client@demo.test", "client", ClientProfile,
    { companyName: "Northwind Studio", industry: "Design", location: "Lahore, Pakistan" });
  await make("Demo Freelancer", "demo_freelancer", "freelancer@demo.test", "freelancer", FreelancerProfile,
    { headline: "MERN Stack Developer", skills: ["react", "node.js", "mongodb"], hourlyRate: 15, location: "Narowal, Pakistan" });

  if (await Project.countDocuments({ client: client._id }) === 0) {
    const cat = (n) => Category.findOne({ slug: slugify(n) });
    const web = await cat("Web Development");
    const design = await cat("UI/UX Design");
    const ai = await cat("Data Science & AI");
    await Project.insertMany([
      { client: client._id, title: "Build a bakery ordering website", category: web._id,
        description: "We need a responsive website where customers can browse our cakes and place pickup orders.",
        skills: ["React", "Node.js", "MongoDB"], budgetType: "fixed", budgetMin: 300, budgetMax: 600,
        experienceLevel: "intermediate", duration: "1_3_months" },
      { client: client._id, title: "Mobile app UI design for a fitness tracker", category: design._id,
        description: "Design about 12 screens in Figma for a workout tracking app, including a small design system.",
        skills: ["Figma", "UI Design"], budgetType: "fixed", budgetMin: 200, budgetMax: 400,
        experienceLevel: "entry", duration: "1_4_weeks" },
      { client: client._id, title: "Stock demand forecasting prototype", category: ai._id,
        description: "Create a simple model that predicts weekly stock needs from past sales for a small shop.",
        skills: ["Python", "Machine Learning"], budgetType: "hourly", budgetMin: 10, budgetMax: 25,
        experienceLevel: "expert", duration: "1_3_months" },
    ]);
  }
  console.log(`Demo accounts ready: client@demo.test / freelancer@demo.test  (password: ${password})`);
}

try {
  await connectDB();
  await seedAdmin();
  await seedCategories();
  if (process.argv.includes("--demo")) await seedDemo();
} catch (err) {
  console.error("Seed failed:", err.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
