import { body, param } from "express-validator";

const LEVELS = ["entry", "intermediate", "expert"];
const DURATIONS = [
  "lt_1_week",
  "1_4_weeks",
  "1_3_months",
  "3_6_months",
  "6_plus_months",
];

export const idParam = [param("id").isMongoId().withMessage("Invalid id")];

const projectFields = (optional) => {
  const f = (chain) => (optional ? chain.optional() : chain);
  return [
    f(body("title"))
      .isString()
      .trim()
      .isLength({ min: 5, max: 120 })
      .withMessage("Title must be 5-120 characters"),
    f(body("description"))
      .isString()
      .trim()
      .isLength({ min: 20, max: 5000 })
      .withMessage("Description must be at least 20 characters"),
    f(body("category")).isMongoId().withMessage("Choose a category"),
    f(body("skills"))
      .isArray({ min: 1, max: 15 })
      .withMessage("Add 1-15 required skills"),
    body("skills.*")
      .optional()
      .isString()
      .trim()
      .isLength({ min: 1, max: 40 })
      .withMessage("Each skill must be 1-40 characters"),
    f(body("budgetType"))
      .isIn(["fixed", "hourly"])
      .withMessage("Choose fixed or hourly budget"),
    f(body("budgetMin"))
      .isFloat({ min: 1 })
      .withMessage("Minimum budget must be at least 1")
      .toFloat(),
    f(body("budgetMax"))
      .isFloat({ min: 1 })
      .withMessage("Maximum budget must be at least 1")
      .toFloat(),
    body("budgetMax")
      .optional()
      .custom(
        (v, { req }) =>
          req.body.budgetMin === undefined ||
          Number(v) >= Number(req.body.budgetMin),
      )
      .withMessage("Maximum budget cannot be lower than the minimum"),
    f(body("experienceLevel"))
      .isIn(LEVELS)
      .withMessage("Choose an experience level"),
    body("duration")
      .optional()
      .isIn(DURATIONS)
      .withMessage("Choose a valid duration"),
    body("deadline")
      .optional({ values: "falsy" })
      .isISO8601()
      .toDate()
      .custom((d) => d > new Date())
      .withMessage("Deadline must be in the future"),
    body("requirements")
      .optional()
      .isString()
      .trim()
      .isLength({ max: 2000 })
      .withMessage("Additional requirements are too long (max 2000)"),
  ];
};

export const createProjectRules = projectFields(false);
export const updateProjectRules = projectFields(true);

export const statusRules = [
  body("status")
    .isIn(["open", "closed"])
    .withMessage("Status must be open or closed"),
];
