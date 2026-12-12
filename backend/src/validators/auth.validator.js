import { body } from "express-validator";

export const registerRules = [
  body("fullName")
    .isString()
    .trim()
    .isLength({ min: 2, max: 60 })
    .withMessage("Full name must be 2-60 characters"),
  body("username")
    .isString()
    .trim()
    .toLowerCase()
    .matches(/^[a-z0-9_]{3,30}$/)
    .withMessage(
      "Username must be 3-30 characters: letters, numbers or underscore",
    ),
  // Lowercase only. normalizeEmail() was removed: it silently deletes dots / "+tags" from Gmail
  // addresses, so users could not log in with the address they typed at registration.
  body("email")
    .isString()
    .trim()
    .isEmail()
    .withMessage("Enter a valid email address")
    .bail()
    .toLowerCase(),
  body("password")
    .isString()
    .isLength({ min: 8, max: 72 })
    .withMessage("Password must be 8-72 characters")
    .matches(/[A-Za-z]/)
    .withMessage("Password must contain a letter")
    .matches(/\d/)
    .withMessage("Password must contain a number"),
  body("confirmPassword")
    .custom((value, { req }) => value === req.body.password)
    .withMessage("Passwords do not match"),
  body("role")
    .isIn(["client", "freelancer"])
    .withMessage("Choose Client or Freelancer"),
];

export const loginRules = [
  body("identifier")
    .isString()
    .trim()
    .notEmpty()
    .withMessage("Enter your email or username"),
  body("password").isString().notEmpty().withMessage("Enter your password"),
];

export const verifyRules = [
  body("email").isEmail().withMessage("Enter a valid email address").bail().toLowerCase(),
  body("emailCode").isString().matches(/^\d{6}$/).withMessage("Enter the six-digit email code"),
];

export const resendVerificationRules = [
  body("email").isEmail().withMessage("Enter a valid email address").bail().toLowerCase(),
];
