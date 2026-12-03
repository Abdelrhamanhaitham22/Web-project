import { validationResult } from "express-validator";
import { ApiError } from "../utils/ApiError.js";

export function validateRequest(chains = []) {
  return async function validate(req, _res, next) {
    try {
      await Promise.all(chains.map((chain) => chain.run(req)));
      const result = validationResult(req);

      if (!result.isEmpty()) {
        const errors = result.array().map(({ path, param, msg }) => ({
          field: path ?? param ?? "request",
          message: String(msg),
        }));
        return next(new ApiError(400, "Validation failed.", "VALIDATION_ERROR", errors));
      }

      return next();
    } catch (error) {
      return next(error);
    }
  };
}
