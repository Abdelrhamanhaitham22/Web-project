import { User } from "../models/User.js";
import { readSession } from "../utils/auth.js";
import { env } from "../config/env.js";
import { ApiError } from "../utils/ApiError.js";

const unsafeMethods = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function requireSameOrigin(req, _res, next) {
  if (!unsafeMethods.has(req.method)) return next();
  const origin = req.get("origin");
  if (origin && origin !== env.frontendOrigin) {
    return next(new ApiError(403, "Request origin is not allowed.", "ORIGIN_FORBIDDEN"));
  }
  return next();
}

export async function requireAuth(req, _res, next) {
  try {
    const payload = readSession(req.cookies?.bookstore_session || "");
    if (!payload) throw new ApiError(401, "Please sign in to continue.", "UNAUTHENTICATED");
    const user = await User.findById(payload.sub).select("+tokenVersion");
    if (!user || user.status !== "active" || user.tokenVersion !== payload.ver) {
      throw new ApiError(401, "Your session is no longer valid. Please sign in again.", "SESSION_INVALID");
    }
    req.user = user;
    return next();
  } catch (error) {
    return next(error);
  }
}

export function requireRole(...roles) {
  return function authorize(req, _res, next) {
    if (!req.user || !roles.includes(req.user.role)) {
      return next(new ApiError(403, "You do not have permission to perform this action.", "FORBIDDEN"));
    }
    return next();
  };
}

export function requireCsrf(req, _res, next) {
  const cookie = req.cookies?.bookstore_csrf;
  const header = req.get("x-csrf-token");
  if (!cookie || !header || cookie.length !== header.length || !Buffer.from(cookie).equals(Buffer.from(header))) {
    return next(new ApiError(403, "Security token is missing or invalid.", "CSRF_INVALID"));
  }
  return next();
}
