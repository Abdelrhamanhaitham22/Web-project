import { randomBytes } from "node:crypto";
import { Router } from "express";
import { body, param, query } from "express-validator";
import mongoose from "mongoose";
import { env } from "../config/env.js";
import { Book } from "../models/Book.js";
import { Cart } from "../models/Cart.js";
import { Category } from "../models/Category.js";
import { Listing } from "../models/Listing.js";
import { Order } from "../models/Order.js";
import { cartView, getOrCreateCart } from "./cart.routes.js";
import { requireAuth, requireCsrf, requireRole } from "../middleware/auth.middleware.js";
import { validateRequest } from "../middleware/validation.middleware.js";
import { ApiError } from "../utils/ApiError.js";
import { successResponse } from "../utils/ApiResponse.js";

const router = Router();
const buyerOnly = [requireAuth, requireRole("buyer", "seller")];
const orderSort = { createdAt: -1 };

export function publicOrder(order) {
  return {
    id: String(order._id), orderNumber: order.orderNumber, status: order.status, paymentMethod: order.paymentMethod,
    paymentStatus: order.paymentStatus, subtotalMinor: order.subtotalMinor, shippingCostMinor: order.shippingCostMinor,
    totalMinor: order.totalMinor, currency: order.currency, shippingAddress: order.shippingAddress,
    items: order.items.map((item) => ({
      id: String(item._id), itemType: item.itemType, itemId: String(item.bookId || item.listingId),
      title: item.title, author: item.author, image: item.image, format: item.format,
      conditionGrade: item.conditionGrade, quantity: item.quantity, unitPriceMinor: item.unitPriceMinor,
      lineTotalMinor: item.lineTotalMinor, fulfillmentStatus: item.fulfillmentStatus,
      itemUrl: item.itemType === "listing"
        ? `/pages/listing-details.html?id=${encodeURIComponent(String(item.listingId))}`
        : `/pages/book-details.html?id=${encodeURIComponent(String(item.bookId))}`,
    })),
    statusHistory: order.statusHistory.map((event) => ({ status: event.status, timestamp: event.timestamp, note: event.note || "" })),
    cancellationReason: order.cancellationReason || "",
    createdAt: order.createdAt, updatedAt: order.updatedAt,
  };
}

function deriveOrderStatus(items) {
  const liveItems = items.filter((item) => item.fulfillmentStatus !== "cancelled");
  if (!liveItems.length) return "CANCELLED";
  const statusMap = { pending: [0, "CONFIRMED"], processing: [1, "PROCESSING"], shipped: [2, "SHIPPED"], delivered: [3, "DELIVERED"], completed: [4, "COMPLETED"] };
  const progress = Math.min(...liveItems.map((item) => statusMap[item.fulfillmentStatus]?.[0] ?? 0));
  return Object.values(statusMap).find(([rank]) => rank === progress)?.[1] || "CONFIRMED";
}

function sellerOrderView(order, sellerId) {
  const scoped = order.toObject();
  scoped.items = scoped.items.filter((item) => String(item.sellerId) === String(sellerId));
  return {
    id: String(order._id), orderNumber: order.orderNumber, status: order.status, paymentStatus: order.paymentStatus,
    createdAt: order.createdAt,
    items: scoped.items.map((item) => ({
      id: String(item._id), title: item.title, author: item.author, image: item.image,
      quantity: item.quantity, unitPriceMinor: item.unitPriceMinor, lineTotalMinor: item.lineTotalMinor,
      fulfillmentStatus: item.fulfillmentStatus, conditionGrade: item.conditionGrade,
    })),
  };
}

async function validateAddress(user, addressId) {
  const targetUser = user;
  if (!targetUser) throw new ApiError(401, "Please sign in to continue.", "SESSION_INVALID");
  const address = targetUser.addresses.id(addressId);
  if (!address) throw new ApiError(400, "Choose one of your saved shipping addresses.", "ADDRESS_INVALID", [{ field: "addressId", message: "Select a saved address." }]);
  return address;
}

function addressSnapshot(address) {
  return Object.fromEntries(["fullName", "phone", "country", "governorate", "city", "street", "buildingNumber", "apartmentNumber", "postalCode", "additionalDetails"]
    .map((key) => [key, address[key] || ""]));
}

async function checkoutItems(cart, buyerId) {
  const resolved = [];
  for (const cartItem of cart.items) {
    if (cartItem.itemType === "book") {
      const book = await Book.findOne({ _id: cartItem.bookId, isActive: true });
      if (!book) throw new ApiError(409, "A book in your cart is no longer available.", "INVENTORY_CONFLICT");
      if (book.format !== "physical") throw new ApiError(400, "Digital book checkout is not available yet.", "DIGITAL_CHECKOUT_UNAVAILABLE");
      if (book.stock - book.reservedStock < cartItem.quantity) throw new ApiError(409, `${book.title} no longer has enough stock.`, "INVENTORY_CONFLICT");
      resolved.push({
        cartItem, type: "book", document: book, quantity: cartItem.quantity,
        lineTotalMinor: book.priceMinor * cartItem.quantity,
        snapshot: {
          itemType: "book", bookId: book._id, title: book.title, author: book.author,
          image: book.images[0]?.secureUrl || "", format: book.format, quantity: cartItem.quantity,
          unitPriceMinor: book.priceMinor, lineTotalMinor: book.priceMinor * cartItem.quantity, fulfillmentStatus: "pending",
        },
      });
      continue;
    }
    const listing = await Listing.findOne({ _id: cartItem.listingId, status: "active" });
    if (!listing) throw new ApiError(409, "A secondhand book in your cart is no longer available.", "INVENTORY_CONFLICT");
    if (String(listing.sellerId) === String(buyerId)) throw new ApiError(400, "You cannot purchase your own listing.", "OWN_LISTING_PURCHASE_FORBIDDEN");
    resolved.push({
      cartItem, type: "listing", document: listing, quantity: 1, lineTotalMinor: listing.priceMinor,
      snapshot: {
        itemType: "listing", listingId: listing._id, sellerId: listing.sellerId, title: listing.title,
        author: listing.author, image: listing.images[0]?.secureUrl || "", format: "physical",
        conditionGrade: listing.conditionGrade, quantity: 1, unitPriceMinor: listing.priceMinor,
        lineTotalMinor: listing.priceMinor, fulfillmentStatus: "pending",
      },
    });
  }
  return resolved;
}

async function commitCheckout({ buyer, addressId, idempotencyKey }) {
  const existing = await Order.findOne({ userId: buyer._id, idempotencyKey });
  if (existing) return { order: existing, wasExisting: true };
  const address = await validateAddress(buyer, addressId);
  const cart = await Cart.findOne({ userId: buyer._id });
  if (!cart?.items.length) throw new ApiError(400, "Your cart is empty.", "CART_EMPTY");
  const items = await checkoutItems(cart, buyer._id);
  const subtotalMinor = items.reduce((sum, item) => sum + item.lineTotalMinor, 0);
  const shippingCostMinor = items.some((item) => item.snapshot.format === "physical") ? env.shippingCostMinor : 0;
  const orderId = new mongoose.Types.ObjectId();
  const now = new Date();
  const changedItems = [];
  let order = null;
  try {
    for (const item of items) {
      if (item.type === "book") {
        const changed = await Book.updateOne({
          _id: item.document._id, isActive: true, format: "physical",
          $expr: { $gte: [{ $subtract: ["$stock", "$reservedStock"] }, item.quantity] },
        }, { $inc: { stock: -item.quantity, __v: 1 } });
        if (changed.modifiedCount !== 1) throw new ApiError(409, `${item.document.title} stock changed. Refresh your cart.`, "INVENTORY_CONFLICT");
      } else {
        const changed = await Listing.updateOne({ _id: item.document._id, status: "active", sellerId: { $ne: buyer._id } }, {
          $set: { status: "sold", soldAt: now, reservationOrderId: orderId }, $inc: { __v: 1 },
        });
        if (changed.modifiedCount !== 1) throw new ApiError(409, `${item.document.title} was purchased by someone else.`, "INVENTORY_CONFLICT");
      }
      changedItems.push(item);
    }
    const orderNumber = `CC-${now.toISOString().slice(0, 10).replaceAll("-", "")}-${randomBytes(4).toString("hex").toUpperCase()}`;
    order = await Order.create({
      _id: orderId, userId: buyer._id, orderNumber, items: items.map((item) => item.snapshot),
      shippingAddress: addressSnapshot(address), subtotalMinor, shippingCostMinor, totalMinor: subtotalMinor + shippingCostMinor,
      currency: "EGP", paymentMethod: "cod", paymentStatus: "UNPAID", status: "CONFIRMED", idempotencyKey,
      statusHistory: [{ status: "CONFIRMED", timestamp: now, actorId: buyer._id, note: "Cash-on-delivery order created." }],
    });
    cart.items = [];
    await cart.save();
    return { order, wasExisting: false };
  } catch (error) {
    if (order) await Order.deleteOne({ _id: order._id }).catch(() => {});
    for (const item of [...changedItems].reverse()) {
      if (item.type === "book") {
        await Book.updateOne({ _id: item.document._id }, { $inc: { stock: item.quantity, __v: 1 } }).catch(() => {});
      } else {
        await Listing.updateOne({ _id: item.document._id, status: "sold", reservationOrderId: orderId }, {
          $set: { status: "active", soldAt: null, reservationOrderId: null }, $inc: { __v: 1 },
        }).catch(() => {});
      }
    }
    if (error.code === 11000) {
      const duplicate = await Order.findOne({ userId: buyer._id, idempotencyKey });
      if (duplicate) return { order: duplicate, wasExisting: true };
    }
    throw error;
  }
}

router.post("/checkout/preview", ...buyerOnly, requireCsrf, validateRequest([
  body("addressId").optional({ values: "falsy" }).isMongoId(), body("paymentMethod").isIn(["cod", "stripe"]),
]), async (req, res, next) => {
  try {
    const address = req.body.addressId ? await validateAddress(req.user, req.body.addressId) : null;
    const cart = await getOrCreateCart(req.user._id);
    if (!cart.items.length) throw new ApiError(400, "Your cart is empty.", "CART_EMPTY");
    const view = await cartView(cart, req.user._id);
    const warnings = [...view.warnings];
    if (req.body.paymentMethod === "cod" && view.items.some((item) => item.format === "digital")) warnings.push({ code: "DIGITAL_COD_UNAVAILABLE", message: "Digital books require online payment." });
    if (req.body.paymentMethod === "stripe" && !(/^sk_(?:test|live)_/.test(env.stripeSecretKey) && env.stripeWebhookSecret)) {
      const hasDigital = view.items.some((item) => item.available && item.format === "digital");
      warnings.push({ code: "STRIPE_UNAVAILABLE", message: hasDigital ? "Digital editions require online payment, but online payment is not configured yet." : "Online payment is not configured yet." });
    }
    if (view.items.some((item) => item.format === "physical" || item.itemType === "listing") && !address) warnings.push({ code: "ADDRESS_REQUIRED", message: "Choose a saved shipping address for physical books." });
    const physicalItems = view.items.some((item) => item.available && item.format === "physical");
    const shippingCostMinor = physicalItems ? env.shippingCostMinor : 0;
    return successResponse(res, {
      items: view.items, address: address ? addressSnapshot(address) : null, subtotalMinor: view.subtotalMinor,
      shippingCostMinor: req.body.paymentMethod === "stripe" && !physicalItems ? 0 : shippingCostMinor,
      totalMinor: view.subtotalMinor + (req.body.paymentMethod === "stripe" && !physicalItems ? 0 : shippingCostMinor), currency: "EGP", paymentMethod: req.body.paymentMethod,
      warnings, canCheckout: warnings.length === 0 && view.items.length > 0,
    });
  } catch (error) { return next(error); }
});

router.post("/checkout", ...buyerOnly, requireCsrf, validateRequest([
  body("addressId").isMongoId(), body("paymentMethod").isIn(["cod"]), body("idempotencyKey").isString().trim().isLength({ min: 8, max: 100 }),
]), async (req, res, next) => {
  try {
    if (req.body.paymentMethod !== "cod") throw new ApiError(400, "Use the secure online payment flow for card payments.", "PAYMENT_METHOD_UNAVAILABLE");
    const { order, wasExisting } = await commitCheckout({ buyer: req.user, addressId: req.body.addressId, idempotencyKey: req.body.idempotencyKey });
    return successResponse(res, { order: publicOrder(order) }, { status: wasExisting ? 200 : 201, message: wasExisting ? "This checkout was already placed." : "Order created successfully." });
  } catch (error) { return next(error); }
});

router.get("/orders", ...buyerOnly, validateRequest([
  query("page").optional().isInt({ min: 1 }), query("limit").optional().isInt({ min: 1, max: 50 }),
]), async (req, res, next) => {
  try {
    const page = Number(req.query.page || 1); const limit = Number(req.query.limit || 12);
    const filter = { userId: req.user._id };
    const [orders, totalItems] = await Promise.all([
      Order.find(filter).sort(orderSort).skip((page - 1) * limit).limit(limit), Order.countDocuments(filter),
    ]);
    return res.status(200).json({ success: true, data: orders.map(publicOrder), pagination: {
      page, limit, totalItems, totalPages: Math.ceil(totalItems / limit), hasNextPage: page * limit < totalItems, hasPreviousPage: page > 1,
    } });
  } catch (error) { return next(error); }
});

router.get("/seller/orders", requireAuth, requireRole("seller"), validateRequest([
  query("page").optional().isInt({ min: 1 }), query("limit").optional().isInt({ min: 1, max: 50 }),
]), async (req, res, next) => {
  try {
    const page = Number(req.query.page || 1); const limit = Number(req.query.limit || 12);
    const filter = { "items.sellerId": req.user._id };
    const [orders, totalItems] = await Promise.all([
      Order.find(filter).sort(orderSort).skip((page - 1) * limit).limit(limit), Order.countDocuments(filter),
    ]);
    return res.status(200).json({ success: true, data: orders.map((order) => sellerOrderView(order, req.user._id)), pagination: {
      page, limit, totalItems, totalPages: Math.ceil(totalItems / limit), hasNextPage: page * limit < totalItems, hasPreviousPage: page > 1,
    } });
  } catch (error) { return next(error); }
});

router.get("/seller/dashboard", requireAuth, requireRole("seller"), async (req, res, next) => {
  try {
    const rows = await Order.aggregate([
      { $match: { "items.sellerId": req.user._id, status: { $nin: ["CANCELLED", "EXPIRED", "PENDING_PAYMENT"] }, $or: [{ paymentStatus: "PAID" }, { paymentMethod: "cod", status: "COMPLETED" }] } },
      { $unwind: "$items" }, { $match: { "items.sellerId": req.user._id, "items.fulfillmentStatus": { $ne: "cancelled" } } },
      { $group: { _id: null, soldItems: { $sum: "$items.quantity" }, grossMinor: { $sum: "$items.lineTotalMinor" }, orderIds: { $addToSet: "$_id" } } },
      { $project: { soldItems: 1, grossMinor: 1, completedOrders: { $size: "$orderIds" } } },
    ]);
    const pending = await Order.countDocuments({ "items.sellerId": req.user._id, "items.fulfillmentStatus": "pending", status: { $nin: ["CANCELLED", "EXPIRED"] } });
    return successResponse(res, { ...(rows[0] || { soldItems: 0, grossMinor: 0, completedOrders: 0 }), pendingFulfillment: pending, currency: "EGP" });
  } catch (error) { return next(error); }
});

router.patch("/seller/orders/:orderId/items/:itemId", requireAuth, requireRole("seller"), requireCsrf, validateRequest([
  param("orderId").isMongoId(), param("itemId").isMongoId(), body("fulfillmentStatus").isIn(["processing", "shipped", "delivered", "completed"]),
]), async (req, res, next) => {
  try {
    const order = await Order.findById(req.params.orderId);
    if (!order) throw new ApiError(404, "Order not found.", "ORDER_NOT_FOUND");
    if (!["CONFIRMED", "PROCESSING", "SHIPPED", "DELIVERED"].includes(order.status)) throw new ApiError(409, "This order is not open for seller fulfillment updates.", "ORDER_STATUS_CONFLICT");
    const item = order.items.id(req.params.itemId);
    if (!item || String(item.sellerId) !== req.user.id) throw new ApiError(404, "Order item not found.", "ORDER_ITEM_NOT_FOUND");
    const allowed = { pending: "processing", processing: "shipped", shipped: "delivered", delivered: "completed" };
    if (allowed[item.fulfillmentStatus] !== req.body.fulfillmentStatus) throw new ApiError(409, "That fulfillment transition is not allowed.", "FULFILLMENT_STATUS_CONFLICT");
    const previousOrderStatus = order.status;
    item.fulfillmentStatus = req.body.fulfillmentStatus;
    order.status = deriveOrderStatus(order.items);
    order.statusHistory.push({ status: order.status, actorId: req.user._id, note: `Seller updated an item to ${req.body.fulfillmentStatus}.` });
    await order.save();
    return successResponse(res, { order: sellerOrderView(order, req.user._id) }, { message: previousOrderStatus === order.status ? "Item fulfillment updated." : `Order status is now ${order.status}.` });
  } catch (error) { return next(error); }
});

router.get("/orders/:id", requireAuth, validateRequest([param("id").isMongoId()]), async (req, res, next) => {
  try {
    const order = await Order.findById(req.params.id);
    if (!order || (String(order.userId) !== req.user.id && req.user.role !== "admin")) throw new ApiError(404, "Order not found.", "ORDER_NOT_FOUND");
    return successResponse(res, { order: publicOrder(order) });
  } catch (error) { return next(error); }
});

router.post("/orders/:id/cancel", requireAuth, requireRole("buyer", "seller", "admin"), requireCsrf, validateRequest([
  param("id").isMongoId(), body("reason").optional().isString().trim().isLength({ max: 500 }),
]), async (req, res, next) => {
  const restoredBooks = [];
  const restoredListings = [];
  let order;
  try {
    order = await Order.findById(req.params.id);
    if (!order || (String(order.userId) !== req.user.id && req.user.role !== "admin")) throw new ApiError(404, "Order not found.", "ORDER_NOT_FOUND");
    if (order.paymentMethod !== "cod" || order.paymentStatus !== "UNPAID" || !["CONFIRMED", "PROCESSING"].includes(order.status) || order.items.some((item) => ["shipped", "delivered", "completed"].includes(item.fulfillmentStatus))) {
      throw new ApiError(409, "This order can no longer be cancelled.", "ORDER_NOT_CANCELLABLE");
    }
    for (const item of order.items) {
      if (item.fulfillmentStatus === "cancelled") continue;
      if (item.bookId) {
        const restored = await Book.updateOne({ _id: item.bookId }, { $inc: { stock: item.quantity, __v: 1 } });
        if (restored.modifiedCount !== 1) throw new ApiError(409, "An order item could not be restored. Contact support.", "ORDER_INVENTORY_CONFLICT");
        restoredBooks.push({ bookId: item.bookId, quantity: item.quantity });
      } else if (item.listingId) {
        const listing = await Listing.findOne({ _id: item.listingId, status: "sold", reservationOrderId: order._id }).select("categoryId");
        if (!listing) throw new ApiError(409, "A secondhand order item could not be restored. Contact support.", "ORDER_INVENTORY_CONFLICT");
        const categoryActive = await Category.exists({ _id: listing.categoryId, isActive: true });
        const restoredStatus = categoryActive ? "active" : "inactive";
        const restored = await Listing.updateOne({ _id: item.listingId, status: "sold", reservationOrderId: order._id }, {
          $set: { status: restoredStatus, soldAt: null, reservationOrderId: null }, $inc: { __v: 1 },
        });
        if (restored.modifiedCount !== 1) throw new ApiError(409, "A secondhand order item could not be restored. Contact support.", "ORDER_INVENTORY_CONFLICT");
        restoredListings.push({ listingId: item.listingId, restoredStatus });
      }
    }
    for (const item of order.items) item.fulfillmentStatus = "cancelled";
    order.status = "CANCELLED";
    order.cancellationReason = String(req.body.reason || "").trim();
    order.statusHistory.push({ status: "CANCELLED", actorId: req.user._id, note: order.cancellationReason });
    await order.save();
    return successResponse(res, { order: publicOrder(order) }, { message: "Order cancelled." });
  } catch (error) {
    for (const { bookId, quantity } of restoredBooks.reverse()) {
      await Book.updateOne({ _id: bookId }, { $inc: { stock: -quantity, __v: 1 } }).catch(() => {});
    }
    for (const { listingId, restoredStatus } of restoredListings.reverse()) {
      await Listing.updateOne({ _id: listingId, status: restoredStatus, reservationOrderId: null }, {
        $set: { status: "sold", soldAt: new Date(), reservationOrderId: order?._id }, $inc: { __v: 1 },
      }).catch(() => {});
    }
    return next(error);
  }
});

export default router;
