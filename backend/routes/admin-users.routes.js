import { Router } from "express";
import { body, param, query } from "express-validator";
import { User } from "../models/User.js";
import { requireAuth, requireCsrf, requireRole } from "../middleware/auth.middleware.js";
import { validateRequest } from "../middleware/validation.middleware.js";
import { ApiError } from "../utils/ApiError.js";
import { successResponse } from "../utils/ApiResponse.js";
import { safeUser } from "./auth.routes.js";
import { recordAudit } from "../utils/audit.js";

const router = Router();
const adminOnly = [requireAuth, requireRole("admin")];
const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

router.get("/admin/users", ...adminOnly, validateRequest([
  query("page").optional().isInt({ min: 1 }), query("limit").optional().isInt({ min: 1, max: 50 }),
  query("role").optional().isIn(["buyer", "seller", "admin"]), query("status").optional().isIn(["active", "suspended"]),
]), async (req, res, next) => {
  try {
    const page = Number(req.query.page || 1);
    const limit = Number(req.query.limit || 12);
    const filter = {};
    if (req.query.role) filter.role = req.query.role;
    if (req.query.status) filter.status = req.query.status;
    if (req.query.search) filter.$or = [
      { fullName: { $regex: escapeRegex(String(req.query.search).slice(0, 80)), $options: "i" } },
      { email: { $regex: escapeRegex(String(req.query.search).slice(0, 80)), $options: "i" } },
    ];
    const [users, totalItems] = await Promise.all([
      User.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit), User.countDocuments(filter),
    ]);
    return res.status(200).json({
      success: true, data: users.map(safeUser),
      pagination: { page, limit, totalItems, totalPages: Math.ceil(totalItems / limit), hasNextPage: page * limit < totalItems, hasPreviousPage: page > 1 },
    });
  } catch (error) { return next(error); }
});

router.get("/admin/users/:id", ...adminOnly, validateRequest([param("id").isMongoId()]), async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) throw new ApiError(404, "User not found.", "USER_NOT_FOUND");
    return successResponse(res, { user: safeUser(user) });
  } catch (error) { return next(error); }
});

router.patch("/admin/users/:id/status", ...adminOnly, requireCsrf, validateRequest([
  param("id").isMongoId(), body("status").isIn(["active", "suspended"]),
]), async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id).select("+tokenVersion");
    if (!user) throw new ApiError(404, "User not found.", "USER_NOT_FOUND");
    if (user.id === req.user.id && req.body.status === "suspended") throw new ApiError(400, "You cannot suspend your own account.", "SELF_SUSPENSION_FORBIDDEN");
    user.status = req.body.status;
    user.tokenVersion += 1;
    await user.save();
    await recordAudit({ actorId: req.user._id, action: "user.status.updated", resourceType: "user", resourceId: user._id, metadata: { status: user.status } });
    return successResponse(res, { user: safeUser(user) }, { message: "Account status updated." });
  } catch (error) { return next(error); }
});

router.patch("/admin/users/:id/role", ...adminOnly, requireCsrf, validateRequest([
  param("id").isMongoId(), body("role").isIn(["buyer", "seller", "admin"]),
]), async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id).select("+tokenVersion");
    if (!user) throw new ApiError(404, "User not found.", "USER_NOT_FOUND");
    if (user.id === req.user.id) throw new ApiError(400, "Administrators cannot change their own role.", "SELF_ROLE_CHANGE_FORBIDDEN");
    user.role = req.body.role;
    user.tokenVersion += 1;
    await user.save();
    await recordAudit({ actorId: req.user._id, action: "user.role.updated", resourceType: "user", resourceId: user._id, metadata: { role: user.role } });
    return successResponse(res, { user: safeUser(user) }, { message: "Account role updated." });
  } catch (error) { return next(error); }
});

export default router;
