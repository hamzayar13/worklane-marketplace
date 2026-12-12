import { validationResult } from "express-validator";
import ApiError from "../utils/ApiError.js";

// Put after express-validator chains. Turns failures into one 422 response.
export default function validate(req, _res, next) {
  const result = validationResult(req);
  if (result.isEmpty()) return next();
  const errors = result.array({ onlyFirstError: true }).map((e) => ({
    field: e.path,
    message: e.msg,
  }));
  next(new ApiError(422, errors[0].message, errors));
}
