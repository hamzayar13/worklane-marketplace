import jwt from "jsonwebtoken";
import { env } from "../config/env.js";

const COOKIE_NAME = "token";
const SEVEN_DAYS = 7 * 24 * 60 * 60 * 1000;

export const signToken = (id) =>
  jwt.sign({ id }, env.jwtSecret, { expiresIn: env.jwtExpiresIn });

const cookieOptions = () => ({
  httpOnly: true, // JavaScript in the browser cannot read it (blocks XSS theft)
  secure: env.isProd, // HTTPS only in production
  sameSite: "lax",
  path: "/",
});

export function setAuthCookie(res, token) {
  res.cookie(COOKIE_NAME, token, { ...cookieOptions(), maxAge: SEVEN_DAYS });
}

export function clearAuthCookie(res) {
  res.clearCookie(COOKIE_NAME, cookieOptions());
}
