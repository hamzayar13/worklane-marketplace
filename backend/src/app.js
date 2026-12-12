import express from "express";
import helmet from "helmet";
import cors from "cors";
import cookieParser from "cookie-parser";
import morgan from "morgan";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { env } from "./config/env.js";
import sanitize from "./middleware/sanitize.js";
import { apiLimiter } from "./middleware/rateLimit.js";
import { notFound, errorHandler } from "./middleware/error.js";
import routes from "./routes/index.js";

const app = express();

app.disable("x-powered-by");
app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } })); // security headers
app.use(cors({ origin: env.clientUrl, credentials: true })); // only our React app, with cookies
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());
app.use(sanitize); // NoSQL-injection + HTML stripping on every request
if (env.nodeEnv === "development") app.use(morgan("dev"));

const uploadsDir = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "../uploads",
);
app.use("/uploads", express.static(uploadsDir));

app.get("/api/v1/health", (_req, res) =>
  res.json({ success: true, status: "ok" }),
);
app.use("/api/v1", apiLimiter, routes);

app.use(notFound);
app.use(errorHandler);

export default app;
