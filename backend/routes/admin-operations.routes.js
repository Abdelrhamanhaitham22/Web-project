import { Router } from "express";
import { body, param, query } from "express-validator";
import { Book } from "../models/Book.js";
import { Category } from "../models/Category.js";
import { Listing } from "../models/Listing.js";
import { Order } from "../models/Order.js";
import { Review } from "../models/Review.js";
import { User } from "../models/User.js";
import { requireAuth, requireCsrf, requireRole } from "../middleware/auth.middleware.js";
import { validateRequest } from "../middleware/validation.middleware.js";
import { ApiError } from "../utils/ApiError.js";
import { successResponse } from "../utils/ApiResponse.js";
import { recordAudit } from "../utils/audit.js";
import { publicOrder } from "./orders.routes.js";

const router = Router();
const adminOnly = [requireAuth, requireRole("admin")];
const orderTransitions = { CONFIRMED: ["PROCESSING", "processing"], PROCESSING: ["SHIPPED", "shipped"], SHIPPED: ["DELIVERED", "delivered"], DELIVERED: ["COMPLETED", "completed"] };
const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

router.get("/admin/dashboard", ...adminOnly, async (_req, res, next) => {
  try {
    const [bookCount, activeBooks, categoryCount, userCount, sellers, listingStats, orderStats, reviewCount] = await Promise.all([
      Book.countDocuments(), Book.countDocuments({ isActive: true }), Category.countDocuments({ isActive: true }),
      User.countDocuments(), User.countDocuments({ role: "seller", status: "active" }),
      Listing.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
      Order.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]), Review.countDocuments(),
    ]);
    return successResponse(res, {
      books: { total: bookCount, active: activeBooks }, categories: categoryCount,
      users: userCount, activeSellers: sellers,
      listings: Object.fromEntries(listingStats.map(({ _id, count }) => [_id, count])),
      orders: Object.fromEntries(orderStats.map(({ _id, count }) => [_id, count])),
      reviews: reviewCount,
    });
  } catch (error) { return next(error); }
});

router.get("/admin/reports/sales", ...adminOnly, async (_req, res, next) => {
  try {
    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const [totals, daily] = await Promise.all([
      Order.aggregate([
        { $match: { createdAt: { $gte: since }, status: { $nin: ["CANCELLED", "EXPIRED", "PENDING_PAYMENT"] }, $or: [{ paymentStatus: "PAID" }, { paymentMethod: "cod", status: "COMPLETED" }] } },
        { $group: { _id: null, orders: { $sum: 1 }, grossMinor: { $sum: "$totalMinor" } } },
      ]),
      Order.aggregate([
        { $match: { createdAt: { $gte: since }, status: { $nin: ["CANCELLED", "EXPIRED", "PENDING_PAYMENT"] }, $or: [{ paymentStatus: "PAID" }, { paymentMethod: "cod", status: "COMPLETED" }] } },
        { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } }, orders: { $sum: 1 }, grossMinor: { $sum: "$totalMinor" } } },
        { $sort: { _id: 1 } },
      ]),
    ]);
    return successResponse(res, { since, currency: "EGP", total: totals[0] || { orders: 0, grossMinor: 0 }, daily });
  } catch (error) { return next(error); }
});

router.get("/admin/orders", ...adminOnly, validateRequest([
  query("page").optional().isInt({ min: 1 }), query("limit").optional().isInt({ min: 1, max: 50 }),
  query("status").optional().isIn(["PENDING_PAYMENT", "CONFIRMED", "PROCESSING", "SHIPPED", "DELIVERED", "COMPLETED", "CANCELLED", "EXPIRED"]),
  query("search").optional().isString().isLength({ max: 100 }),
]), async (req, res, next) => {
  try {
    const page = Number(req.query.page || 1); const limit = Number(req.query.limit || 12); const filter = {};
    if (req.query.status) filter.status = req.query.status;
    if (req.query.search) filter.orderNumber = { $regex: escapeRegex(String(req.query.search).slice(0, 100)), $options: "i" };
    const [orders, totalItems] = await Promise.all([
      Order.find(filter).populate("userId", "fullName email").sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
      Order.countDocuments(filter),
    ]);
    return res.status(200).json({ success: true, data: orders.map((order) => ({
      ...publicOrder(order), buyer: order.userId ? { id: order.userId.id, fullName: order.userId.fullName, email: order.userId.email } : null,
    })), pagination: { page, limit, totalItems, totalPages: Math.ceil(totalItems / limit), hasNextPage: page * limit < totalItems, hasPreviousPage: page > 1 } });
  } catch (error) { return next(error); }
});

router.patch("/admin/orders/:id/status", ...adminOnly, requireCsrf, validateRequest([
  param("id").isMongoId(), body("status").isIn(["PROCESSING", "SHIPPED", "DELIVERED", "COMPLETED"]),
]), async (req, res, next) => {
  try {
    const order = await Order.findById(req.params.id);
    if (!order) throw new ApiError(404, "Order not found.", "ORDER_NOT_FOUND");
    const transition = orderTransitions[order.status];
    if (!transition || transition[0] !== req.body.status) throw new ApiError(409, "That order status transition is not allowed.", "ORDER_STATUS_CONFLICT");
    for (const item of order.items) {
      if (item.fulfillmentStatus === "cancelled") continue;
      if (item.fulfillmentStatus !== transition[1] && !(transition[1] === "processing" && item.fulfillmentStatus === "pending")) {
        throw new ApiError(409, "Order items are not in a state that supports this transition.", "ORDER_STATUS_CONFLICT");
      }
      item.fulfillmentStatus = transition[1];
    }
    order.status = req.body.status;
    order.statusHistory.push({ status: order.status, actorId: req.user._id, note: "Updated by an administrator." });
    await order.save();
    await recordAudit({ actorId: req.user._id, action: "order.status.updated", resourceType: "order", resourceId: order._id, metadata: { status: order.status } });
    return successResponse(res, { order: publicOrder(order) }, { message: "Order status updated." });
  } catch (error) { return next(error); }
});

export default router;
