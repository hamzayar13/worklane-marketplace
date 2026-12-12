import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { env } from "../config/env.js";
import ApiError from "../utils/ApiError.js";

const CODE_LENGTH = 6;
const CODE_TTL_MS = 10 * 60 * 1000;

export const createVerificationCode = () =>
  env.nodeEnv === "test"
    ? "123456"
    : String(randomInt(0, 10 ** CODE_LENGTH)).padStart(CODE_LENGTH, "0");

export const hashVerificationCode = (userId, code) =>
  createHmac("sha256", env.jwtSecret)
    .update(`${userId}:email:${code}`)
    .digest("hex");

export const verificationExpiry = () => new Date(Date.now() + CODE_TTL_MS);

export const matchesVerificationCode = (userId, code, storedHash) => {
  if (!storedHash || !/^\d{6}$/.test(String(code || ""))) return false;
  const actual = Buffer.from(hashVerificationCode(userId, code), "hex");
  const expected = Buffer.from(storedHash, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
};

export async function sendVerificationEmail(email, code) {
  if (env.nodeEnv === "test") return;
  if (!env.resendApiKey || !env.emailFrom) {
    // Development convenience only: without Resend credentials, print the code in the backend terminal.
    if (!env.isProd) {
      console.warn(`[DEV] Resend is not configured. Verification code for ${email}: ${code}`);
      return;
    }
    throw new ApiError(503, "Email service is not configured. Add RESEND_API_KEY and EMAIL_FROM to backend/.env.");
  }

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.resendApiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: env.emailFrom,
      to: [email],
      subject: "Verify your Worklane account",
      text: `Your Worklane verification code is ${code}. It expires in 10 minutes.`,
      html: `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;padding:24px;color:#202b36"><h2>Verify your Worklane account</h2><p>Enter this code in Worklane to confirm your email address:</p><p style="font-size:30px;font-weight:700;letter-spacing:8px">${code}</p><p>This code expires in 10 minutes. Do not share it with anyone.</p></div>`,
    }),
  });

  if (!response.ok) {
    const details = await response.text();
    console.error("Resend email error:", details);
    throw new ApiError(502, "The verification email could not be sent. Check your email provider settings.");
  }
}
