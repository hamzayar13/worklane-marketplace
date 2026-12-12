import { body, query } from "express-validator";

// Proposals may arrive as JSON or multipart/form-data (when an attachment is included),
// so numbers are converted with toFloat()/toInt() instead of trusting the type.
const fields = (optional) => {
  const f = (chain) => (optional ? chain.optional() : chain);
  return [
    f(body("coverLetter"))
      .isString()
      .trim()
      .isLength({ min: 30, max: 3000 })
      .withMessage("Cover letter must be 30-3000 characters"),
    f(body("price"))
      .isFloat({ min: 1, max: 10000000 })
      .withMessage("Price must be a number of at least 1")
      .toFloat(),
    f(body("deliveryDays"))
      .isInt({ min: 1, max: 730 })
      .withMessage("Delivery time must be 1-730 days")
      .toInt(),
    body("experience")
      .optional({ values: "falsy" })
      .isString()
      .trim()
      .isLength({ max: 1500 })
      .withMessage("Relevant experience is too long (max 1500)"),
  ];
};

export const createProposalRules = [
  body("project").isMongoId().withMessage("Invalid project"),
  ...fields(false),
];

export const updateProposalRules = fields(true);

export const listProposalsQuery = [
  query("status")
    .optional()
    .isIn(["pending", "accepted", "rejected", "withdrawn"])
    .withMessage("Invalid status filter"),
  query("sort")
    .optional()
    .isIn(["newest", "oldest", "price_low", "price_high"])
    .withMessage("Invalid sort"),
];
