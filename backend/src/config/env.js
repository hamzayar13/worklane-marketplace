import "dotenv/config";

const isTest = process.env.NODE_ENV === "test";

if (!process.env.JWT_SECRET && !isTest) {
  throw new Error("JWT_SECRET is missing. Copy .env.example to .env and set it.");
}

export const env = {
  nodeEnv: process.env.NODE_ENV || "development",
  port: Number(process.env.PORT) || 5001,
  clientUrl: process.env.CLIENT_URL || "http://localhost:5173",
  mongoUri: process.env.MONGO_URI || "mongodb://127.0.0.1:27017/worklane_marketplace",
  jwtSecret: process.env.JWT_SECRET || "test-only-secret",
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "7d",
  resendApiKey: process.env.RESEND_API_KEY || "",
  emailFrom: process.env.EMAIL_FROM || "",
  isProd: process.env.NODE_ENV === "production",
};
