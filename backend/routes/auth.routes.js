import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { body } from "express-validator";
import { User } from "../models/User.js";
import { requireAuth, requireCsrf } from "../middleware/auth.middleware.js";
import { validateRequest } from "../middleware/validation.middleware.js";
import { ApiError } from "../utils/ApiError.js";
import { successResponse } from "../utils/ApiResponse.js";
import { clearSessionCookies, createSession, hashPassword, setSessionCookies, verifyPassword } from "../utils/auth.js";

const router = Router();
const credentialLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { success: false, message: "Too many sign-in attempts. Try again later.", code: "AUTH_RATE_LIMITED" },
});
const emailRule = body("email").trim().isEmail().withMessage("Enter a valid email address.").normalizeEmail();
const passwordRule = body("password").isString().isLength({ min: 10, max: 128 }).withMessage("Password must be 10–128 characters.");
const safeUser = (user) => ({
  id: user.id, fullName: user.fullName, email: user.email, phone: user.phone,
  avatar: user.avatar, role: user.role, status: user.status, addresses: user.addresses,
  createdAt: user.createdAt,
});

router.post("/auth/register", credentialLimiter, validateRequest([
  body("fullName").trim().isLength({ min: 2, max: 100 }).withMessage("Name must be 2–100 characters."),
  emailRule,
  passwordRule,
  body("role").optional().isIn(["buyer", "seller"]).withMessage("Choose buyer or seller."),
]), async (req, res, next) => {
  try {
    const { fullName, email, password } = req.body;
    const role = req.body.role === "seller" ? "seller" : "buyer";
    if (await User.exists({ email })) throw new ApiError(409, "An account with this email already exists.", "EMAIL_ALREADY_REGISTERED");
    const user = await User.create({ fullName, email, passwordHash: await hashPassword(password), role });
    user.tokenVersion = 0;
    setSessionCookies(res, createSession(user));
    return successResponse(res, { user: safeUser(user) }, { status: 201, message: "Registration successful." });
  } catch (error) {
    return next(error);
  }
});

router.post("/auth/login", credentialLimiter, validateRequest([emailRule, body("password").isString().isLength({ min: 1, max: 128 })]), async (req, res, next) => {
  try {
    const user = await User.findOne({ email: req.body.email }).select("+passwordHash +tokenVersion");
    if (!user || !(await verifyPassword(req.body.password, user.passwordHash))) {
      throw new ApiError(401, "Email or password is incorrect.", "INVALID_CREDENTIALS");
    }
    if (user.status !== "active") throw new ApiError(403, "This account is suspended.", "ACCOUNT_SUSPENDED");
    setSessionCookies(res, createSession(user));
    return successResponse(res, { user: safeUser(user) }, { message: "Login successful." });
  } catch (error) {
    return next(error);
  }
});

router.get("/auth/me", requireAuth, (req, res) => successResponse(res, { user: safeUser(req.user) }));

router.post("/auth/logout", requireAuth, requireCsrf, async (req, res, next) => {
  try {
    req.user.tokenVersion += 1;
    await req.user.save();
    clearSessionCookies(res);
    return successResponse(res, null, { message: "You have signed out." });
  } catch (error) { return next(error); }
});

router.patch("/auth/change-password", requireAuth, requireCsrf, validateRequest([
  body("currentPassword").isString().isLength({ min: 1, max: 128 }),
  body("newPassword").isString().isLength({ min: 10, max: 128 }).withMessage("New password must be 10–128 characters."),
]), async (req, res, next) => {
  try {
    const user = await User.findById(req.user.id).select("+passwordHash +tokenVersion");
    if (!(await verifyPassword(req.body.currentPassword, user.passwordHash))) {
      throw new ApiError(400, "Current password is incorrect.", "CURRENT_PASSWORD_INVALID");
    }
    user.passwordHash = await hashPassword(req.body.newPassword);
    user.tokenVersion += 1;
    await user.save();
    clearSessionCookies(res);
    return successResponse(res, null, { message: "Password changed. Please sign in again." });
  } catch (error) { return next(error); }
});

export { safeUser };
export default router;
