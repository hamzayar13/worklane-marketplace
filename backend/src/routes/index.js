import { Router } from "express";
import authRoutes from "./auth.routes.js";
import categoryRoutes from "./category.routes.js";
import projectRoutes from "./project.routes.js";
import proposalRoutes from "./proposal.routes.js";
import contractRoutes from "./contract.routes.js";
import reviewRoutes from "./review.routes.js";
import transactionRoutes from "./transaction.routes.js";
import savedProjectRoutes from "./savedProject.routes.js";
import profileRoutes from "./profile.routes.js";
import portfolioRoutes from "./portfolio.routes.js";
import messagingRoutes from "./messaging.routes.js";
import notificationRoutes from "./notification.routes.js";
import adminRoutes from "./admin.routes.js";

const router = Router();

router.use("/auth", authRoutes);
router.use("/categories", categoryRoutes);
router.use("/projects", projectRoutes);
router.use("/proposals", proposalRoutes);
router.use("/contracts", contractRoutes);
router.use("/reviews", reviewRoutes);
router.use("/transactions", transactionRoutes);
router.use("/saved-projects", savedProjectRoutes);
router.use("/profiles", profileRoutes);
router.use("/portfolio", portfolioRoutes);
router.use("/conversations", messagingRoutes);
router.use("/notifications", notificationRoutes);
router.use("/admin", adminRoutes);

export default router;
