import { Router } from "express";
import { body, param } from "express-validator";
import { User } from "../models/User.js";
import { requireAuth, requireCsrf, requireRole } from "../middleware/auth.middleware.js";
import { validateRequest } from "../middleware/validation.middleware.js";
import { ApiError } from "../utils/ApiError.js";
import { successResponse } from "../utils/ApiResponse.js";
import { hashPassword } from "../utils/auth.js";
import { safeUser } from "./auth.routes.js";

const router = Router();
const addressFields = ["fullName", "phone", "country", "governorate", "city", "street", "buildingNumber", "apartmentNumber", "postalCode", "additionalDetails"];
const requiredAddressFields = ["fullName", "phone", "country", "governorate", "city", "street", "buildingNumber"];
const addressMax = { fullName: 100, phone: 30, country: 80, governorate: 100, city: 100, street: 160, buildingNumber: 30, apartmentNumber: 30, postalCode: 20, additionalDetails: 300 };
const addressRules = (required = false) => addressFields.map((field) => {
  const rule = body(field);
  return (required || requiredAddressFields.includes(field) ? rule.isString().trim().notEmpty() : rule.optional().isString().trim())
    .isLength({ max: addressMax[field] }).withMessage(`${field} is too long.`);
});

router.get("/users/profile", requireAuth, (req, res) => successResponse(res, { user: safeUser(req.user) }));

router.patch("/users/profile", requireAuth, requireCsrf, validateRequest([
  body("fullName").optional().trim().isLength({ min: 2, max: 100 }).withMessage("Name must be 2–100 characters."),
  body("phone").optional().trim().isLength({ max: 30 }),
]), async (req, res, next) => {
  try {
    const allowed = ["fullName", "phone"];
    for (const key of allowed) if (req.body[key] !== undefined) req.user[key] = req.body[key];
    await req.user.save();
    return successResponse(res, { user: safeUser(req.user) }, { message: "Profile updated." });
  } catch (error) { return next(error); }
});

router.post("/users/become-seller", requireAuth, requireCsrf, requireRole("buyer", "seller"), async (req, res, next) => {
  try {
    req.user.role = "seller";
    await req.user.save();
    return successResponse(res, { user: safeUser(req.user) }, { message: "Seller capabilities are active." });
  } catch (error) { return next(error); }
});

router.patch("/users/role", requireAuth, requireCsrf, requireRole("buyer", "seller"), validateRequest([
  body("role").isIn(["buyer", "seller"]).withMessage("Choose buyer or seller."),
]), async (req, res, next) => {
  try {
    req.user.role = req.body.role;
    await req.user.save();
    return successResponse(res, { user: safeUser(req.user) }, { message: `Your account is now in ${req.user.role} mode.` });
  } catch (error) { return next(error); }
});

router.get("/users/addresses", requireAuth, (req, res) => successResponse(res, { addresses: req.user.addresses }));

router.post("/users/addresses", requireAuth, requireCsrf, validateRequest([
  ...addressRules(true), body("isDefault").optional().isBoolean(),
]), async (req, res, next) => {
  try {
    const address = Object.fromEntries(addressFields.filter((key) => req.body[key] !== undefined).map((key) => [key, req.body[key]]));
    const makeDefault = Boolean(req.body.isDefault) || req.user.addresses.length === 0;
    if (makeDefault) req.user.addresses.forEach((entry) => { entry.isDefault = false; });
    req.user.addresses.push({ ...address, isDefault: makeDefault });
    await req.user.save();
    return successResponse(res, { addresses: req.user.addresses }, { status: 201, message: "Address saved." });
  } catch (error) { return next(error); }
});

router.patch("/users/addresses/:id/default", requireAuth, requireCsrf, validateRequest([param("id").isMongoId().withMessage("Invalid address id.")]), async (req, res, next) => {
  try {
    const address = req.user.addresses.id(req.params.id);
    if (!address) throw new ApiError(404, "Address not found.", "ADDRESS_NOT_FOUND");
    req.user.addresses.forEach((entry) => { entry.isDefault = entry.id === address.id; });
    await req.user.save();
    return successResponse(res, { addresses: req.user.addresses }, { message: "Default address updated." });
  } catch (error) { return next(error); }
});

router.patch("/users/addresses/:id", requireAuth, requireCsrf, validateRequest([
  param("id").isMongoId().withMessage("Invalid address id."),
  ...addressRules(false), body("isDefault").optional().isBoolean(),
]), async (req, res, next) => {
  try {
    const address = req.user.addresses.id(req.params.id);
    if (!address) throw new ApiError(404, "Address not found.", "ADDRESS_NOT_FOUND");
    for (const key of addressFields) if (req.body[key] !== undefined) address[key] = req.body[key];
    if (req.body.isDefault === true) req.user.addresses.forEach((entry) => { entry.isDefault = entry.id === address.id; });
    await req.user.save();
    return successResponse(res, { addresses: req.user.addresses }, { message: "Address updated." });
  } catch (error) { return next(error); }
});

router.delete("/users/addresses/:id", requireAuth, requireCsrf, validateRequest([param("id").isMongoId().withMessage("Invalid address id.")]), async (req, res, next) => {
  try {
    const address = req.user.addresses.id(req.params.id);
    if (!address) throw new ApiError(404, "Address not found.", "ADDRESS_NOT_FOUND");
    const wasDefault = address.isDefault;
    address.deleteOne();
    if (wasDefault && req.user.addresses.length > 0) req.user.addresses[0].isDefault = true;
    await req.user.save();
    return successResponse(res, { addresses: req.user.addresses }, { message: "Address removed." });
  } catch (error) { return next(error); }
});

export default router;
