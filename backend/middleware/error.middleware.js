import { env } from "../config/env.js";

export function errorHandler(error, _req, res, next) {
  if (res.headersSent) {
    return next(error);
  }

  let status = Number.isInteger(error.status) ? error.status : 500;
  let code = error.code ?? "INTERNAL_SERVER_ERROR";
  let message = "An unexpected error occurred.";

  if (error.type === "entity.parse.failed") {
    status = 400;
    code = "INVALID_JSON";
    message = "Request body must contain valid JSON.";
  } else if (error.name === "ValidationError" || error.name === "CastError") {
    status = 400;
    code = "VALIDATION_ERROR";
    message = "Request data is invalid.";
  } else if (error.name === "VersionError") {
    status = 409;
    code = "RESOURCE_CHANGED";
    message = "This record changed while you were working. Refresh and try again.";
  } else if (error.code === 11000) {
    status = 409;
    code = "DUPLICATE_RESOURCE";
    message = "A resource with the same unique value already exists.";
  } else if (status < 500) {
    message = error.message || "The request could not be completed.";
  }

  if (status >= 500) {
    console.error("Request failed with an internal server error.");
    if (env.nodeEnv !== "production" && error.message) {
      message = error.message;
    }
  }

  res.status(status).json({
    success: false,
    message,
    code,
    ...(error.errors ? { errors: error.errors } : {}),
  });
}
