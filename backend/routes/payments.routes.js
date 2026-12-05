import { createHmac, timingSafeEqual } from "node:crypto";
import { Router } from "express";
import { body } from "express-validator";
import mongoose from "mongoose";
import { env } from "../config/env.js";
import { requireAuth, requireCsrf, requireRole } from "../middleware/auth.middleware.js";
import { validateRequest } from "../middleware/validation.middleware.js";
import { Book } from "../models/Book.js";
import { Cart } from "../models/Cart.js";
import { Listing } from "../models/Listing.js";
import { Order } from "../models/Order.js";
import { PaymentEvent } from "../models/PaymentEvent.js";
import { User } from "../models/User.js";
import { ApiError } from "../utils/ApiError.js";
import { successResponse } from "../utils/ApiResponse.js";

const router = Router();
const stripeReady = () => /^sk_(?:test|live)_/.test(env.stripeSecretKey) && Boolean(env.stripeWebhookSecret);
const now = () => new Date();

function stripeSignatureValid(rawBody, signature) {
  if (!env.stripeWebhookSecret || !Buffer.isBuffer(rawBody) || !signature) return false;
  const parts = Object.fromEntries(signature.split(",").map((part) => part.split("=", 2)));
  const timestamp = Number(parts.t);
  if (!Number.isInteger(timestamp) || Math.abs(Date.now() / 1000 - timestamp) > 300 || !parts.v1) return false;
  const expected = createHmac("sha256", env.stripeWebhookSecret).update(`${timestamp}.${rawBody}`).digest("hex");
  const a = Buffer.from(expected); const b = Buffer.from(parts.v1);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function stripeRequest(path, params, idempotencyKey) {
  const response = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: "POST", headers: {
      Authorization: `Bearer ${env.stripeSecretKey}`, "Content-Type": "application/x-www-form-urlencoded",
      ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
    }, body: params.toString(), signal: AbortSignal.timeout(15000),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error?.message || "Stripe could not create the payment session.");
  return result;
}

async function releaseOrderReservation(orderId, status, paymentStatus, session) {
  const order = await Order.findById(orderId).session(session);
  if (!order || order.status !== "PENDING_PAYMENT") return null;
  for (const item of order.items) {
    if (item.bookId && item.format === "physical") {
      await Book.updateOne({ _id: item.bookId, reservedStock: { $gte: item.quantity } }, { $inc: { reservedStock: -item.quantity, __v: 1 } }, { session });
    } else if (item.listingId) {
      await Listing.updateOne({ _id: item.listingId, status: "reserved", reservationOrderId: order._id }, {
        $set: { status: "active", reservationOrderId: null, reservedUntil: null }, $inc: { __v: 1 },
      }, { session });
    }
    item.fulfillmentStatus = "cancelled";
  }
  const cart = await Cart.findOne({ userId: order.userId }).session(session);
  if (cart) {
    for (const item of order.items) {
      if (!item.cartItemId || cart.items.id(item.cartItemId)) continue;
      cart.items.push({ _id: item.cartItemId, itemType: item.itemType, bookId: item.bookId || null, listingId: item.listingId || null, quantity: item.quantity });
    }
    await cart.save({ session });
  }
  order.status = status; order.paymentStatus = paymentStatus;
  order.statusHistory.push({ status, timestamp: now(), note: "Payment reservation released." });
  await order.save({ session });
  return order;
}

router.post("/payments/stripe/session", requireAuth, requireRole("buyer", "seller"), requireCsrf, validateRequest([
  body("addressId").optional({ values: "falsy" }).isMongoId(), body("idempotencyKey").isString().trim().isLength({ min: 8, max: 100 }),
]), async (req, res, next) => {
  const session = await mongoose.startSession();
  let order; let items; let address = null; let cartItemIds = [];
  try {
    if (!stripeReady()) throw new ApiError(503, "Online payment is not configured. Use cash on delivery.", "STRIPE_UNAVAILABLE");
    await session.withTransaction(async () => {
      order = await Order.findOne({ userId: req.user._id, idempotencyKey: req.body.idempotencyKey }).select("+stripeSessionId +stripeCheckoutUrl").session(session);
      if (order) {
        if (order.status !== "PENDING_PAYMENT") throw new ApiError(409, "This checkout attempt is no longer active. Review your cart and try again.", "CHECKOUT_ATTEMPT_CLOSED");
        if (order.stripeCheckoutUrl) return;
        items = order.items; cartItemIds = items.map((item) => item.cartItemId).filter(Boolean);
        return;
      }
      const cart = await Cart.findOne({ userId: req.user._id }).session(session);
      if (!cart?.items.length) throw new ApiError(400, "Your cart is empty.", "CART_EMPTY");
      items = []; cartItemIds = cart.items.map((x) => x._id);
      const hasPhysical = await Promise.all(cart.items.map(async (ci) => ci.itemType === "listing" || Boolean(await Book.exists({ _id: ci.bookId, format: "physical" }).session(session)))).then((x) => x.some(Boolean));
      if (hasPhysical) {
        const user = await User.findById(req.user._id).session(session);
        address = user?.addresses.id(req.body.addressId);
        if (!address) throw new ApiError(400, "Choose a saved shipping address for physical books.", "ADDRESS_INVALID");
        address = Object.fromEntries(["fullName", "phone", "country", "governorate", "city", "street", "buildingNumber", "apartmentNumber", "postalCode", "additionalDetails"].map((key) => [key, address[key] || ""]));
      }
      for (const ci of cart.items) {
        if (ci.itemType === "book") {
          const book = await Book.findOne({ _id: ci.bookId, isActive: true }).session(session);
          if (!book) throw new ApiError(409, "A book in your cart is unavailable.", "INVENTORY_CONFLICT");
          if (book.format === "physical" && book.stock - book.reservedStock < ci.quantity) throw new ApiError(409, `${book.title} has insufficient stock.`, "INVENTORY_CONFLICT");
          items.push({ cartItemId: ci._id, itemType: "book", bookId: book._id, title: book.title, author: book.author, image: book.images[0]?.secureUrl || "", format: book.format, quantity: ci.quantity, unitPriceMinor: book.priceMinor, lineTotalMinor: book.priceMinor * ci.quantity, fulfillmentStatus: "pending" });
        } else {
          const listing = await Listing.findOne({ _id: ci.listingId, status: "active", sellerId: { $ne: req.user._id } }).session(session);
          if (!listing) throw new ApiError(409, "A secondhand book in your cart is unavailable.", "INVENTORY_CONFLICT");
          items.push({ cartItemId: ci._id, itemType: "listing", listingId: listing._id, sellerId: listing.sellerId, title: listing.title, author: listing.author, image: listing.images[0]?.secureUrl || "", format: "physical", conditionGrade: listing.conditionGrade, quantity: 1, unitPriceMinor: listing.priceMinor, lineTotalMinor: listing.priceMinor, fulfillmentStatus: "pending" });
        }
      }
      const subtotalMinor = items.reduce((sum, x) => sum + x.lineTotalMinor, 0);
      const shippingCostMinor = items.some((x) => x.format === "physical") ? env.shippingCostMinor : 0;
      if (subtotalMinor + shippingCostMinor < 1) throw new ApiError(400, "Online payment requires a non-zero order total.", "PAYMENT_AMOUNT_INVALID");
      const id = new mongoose.Types.ObjectId(); const createdAt = now();
      for (const item of items) {
        if (item.bookId && item.format === "physical") {
          const updated = await Book.updateOne({ _id: item.bookId, isActive: true, $expr: { $gte: [{ $subtract: ["$stock", "$reservedStock"] }, item.quantity] } }, { $inc: { reservedStock: item.quantity, __v: 1 } }, { session });
          if (!updated.modifiedCount) throw new ApiError(409, `${item.title} is no longer available.`, "INVENTORY_CONFLICT");
        } else if (item.listingId) {
          const updated = await Listing.updateOne({ _id: item.listingId, status: "active" }, { $set: { status: "reserved", reservationOrderId: id, reservedUntil: new Date(Date.now() + 30 * 60 * 1000) }, $inc: { __v: 1 } }, { session });
          if (!updated.modifiedCount) throw new ApiError(409, `${item.title} is no longer available.`, "INVENTORY_CONFLICT");
        }
      }
      [order] = await Order.create([{
        _id: id, userId: req.user._id, orderNumber: `CC-${createdAt.toISOString().slice(0,10).replaceAll("-","")}-${id.toString().slice(-8).toUpperCase()}`,
        items, shippingAddress: address, subtotalMinor, shippingCostMinor, totalMinor: subtotalMinor + shippingCostMinor,
        currency: "EGP", paymentMethod: "stripe", paymentStatus: "PENDING", status: "PENDING_PAYMENT", idempotencyKey: req.body.idempotencyKey,
        reservationExpiresAt: new Date(Date.now() + 30 * 60 * 1000), statusHistory: [{ status: "PENDING_PAYMENT", actorId: req.user._id, note: "Inventory reserved for online payment." }],
      }], { session });
    });
    if (order?.stripeCheckoutUrl) return successResponse(res, { checkoutUrl: order.stripeCheckoutUrl, orderId: String(order._id) });
    const params = new URLSearchParams();
    params.set("mode", "payment"); params.set("success_url", `${env.frontendOrigin}/pages/order-success.html?id=${order._id}&payment=return`); params.set("cancel_url", `${env.frontendOrigin}/pages/checkout.html?payment=cancelled`);
    params.set("client_reference_id", String(order._id)); params.set("metadata[orderId]", String(order._id)); params.set("expires_at", String(Math.floor(order.reservationExpiresAt.getTime() / 1000)));
    items.forEach((item, i) => {
      params.set(`line_items[${i}][price_data][currency]`, "egp"); params.set(`line_items[${i}][price_data][unit_amount]`, String(item.unitPriceMinor));
      params.set(`line_items[${i}][price_data][product_data][name]`, item.title.slice(0, 120)); params.set(`line_items[${i}][quantity]`, String(item.quantity));
    });
    if (order.shippingCostMinor) {
      const index = items.length; params.set(`line_items[${index}][price_data][currency]`, "egp"); params.set(`line_items[${index}][price_data][unit_amount]`, String(order.shippingCostMinor)); params.set(`line_items[${index}][price_data][product_data][name]`, "Shipping"); params.set(`line_items[${index}][quantity]`, "1");
    }
    const stripeSession = await stripeRequest("checkout/sessions", params, `checkout-${order._id}`);
    const saveSession = await Order.updateOne({ _id: order._id, status: "PENDING_PAYMENT" }, { $set: { stripeSessionId: stripeSession.id, stripeCheckoutUrl: stripeSession.url } });
    if (!saveSession.modifiedCount) throw new Error("Payment session could not be attached to the order.");
    await Cart.updateOne({ userId: req.user._id }, { $pull: { items: { _id: { $in: cartItemIds } } } });
    return successResponse(res, { checkoutUrl: stripeSession.url, orderId: String(order._id) }, { status: 201, message: "Continue to secure payment." });
  } catch (error) {
    if (order?._id && order.status === "PENDING_PAYMENT" && !order.stripeSessionId) {
      const release = await mongoose.startSession();
      try { await release.withTransaction(async () => { await releaseOrderReservation(order._id, "EXPIRED", "FAILED", release); }); }
      catch {} finally { await release.endSession(); }
    }
    return next(error instanceof ApiError ? error : new ApiError(502, "Online payment could not be started. Your cart is still available.", "STRIPE_SESSION_FAILED"));
  } finally { await session.endSession(); }
});

router.post("/payments/stripe/webhook", async (req, res) => {
  if (!stripeSignatureValid(req.body, req.get("stripe-signature"))) return res.status(400).send("Invalid signature");
  let event;
  try { event = JSON.parse(req.body.toString("utf8")); } catch { return res.status(400).send("Invalid event"); }
  const object = event.data?.object;
  const orderId = object?.metadata?.orderId || object?.client_reference_id;
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const seen = await PaymentEvent.findOne({ eventId: event.id }).session(session);
      if (seen?.status === "processed") return;
      const [record] = seen ? [seen] : await PaymentEvent.create([{ eventId: event.id, eventType: event.type, status: "received" }], { session });
      const order = orderId && await Order.findById(orderId).select("+stripeSessionId").session(session);
      if (!order || (object.id && object.id.startsWith("cs_") && order.stripeSessionId !== object.id)) { record.status = "failed"; await record.save({ session }); return; }
      if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
        if (object.payment_status === "paid" && order.status === "PENDING_PAYMENT") {
          if (Number(object.amount_total) !== order.totalMinor || String(object.currency).toUpperCase() !== "EGP") throw new Error("Stripe payment amount does not match the order.");
          for (const item of order.items) {
            if (item.bookId && item.format === "physical") {
              const changed = await Book.updateOne({ _id: item.bookId, reservedStock: { $gte: item.quantity }, stock: { $gte: item.quantity } }, { $inc: { stock: -item.quantity, reservedStock: -item.quantity, __v: 1 } }, { session });
              if (!changed.modifiedCount) throw new Error("Payment inventory reservation is inconsistent.");
            } else if (item.listingId) {
              const changed = await Listing.updateOne({ _id: item.listingId, status: "reserved", reservationOrderId: order._id }, { $set: { status: "sold", soldAt: now(), reservedUntil: null }, $inc: { __v: 1 } }, { session });
              if (!changed.modifiedCount) throw new Error("Payment listing reservation is inconsistent.");
            }
          }
          order.paymentStatus = "PAID"; order.status = "CONFIRMED"; order.paymentIntentId = String(object.payment_intent || "");
          order.statusHistory.push({ status: "CONFIRMED", note: "Stripe payment confirmed." }); await order.save({ session });
        }
      } else if (["checkout.session.expired", "checkout.session.async_payment_failed"].includes(event.type)) {
        await releaseOrderReservation(order._id, "EXPIRED", "FAILED", session);
      }
      record.orderId = order._id; record.status = "processed"; record.processedAt = now(); await record.save({ session });
    });
    return res.status(200).json({ received: true });
  } catch (error) {
    console.error("Stripe webhook could not be processed."); return res.status(500).send("Webhook processing failed");
  } finally { await session.endSession(); }
});

export async function releaseExpiredPaymentReservations() {
  if (mongoose.connection.readyState !== 1) return;
  const expired = await Order.find({ status: "PENDING_PAYMENT", reservationExpiresAt: { $lte: now() } }).select("_id").limit(100);
  for (const candidate of expired) {
    const session = await mongoose.startSession();
    try { await session.withTransaction(async () => { await releaseOrderReservation(candidate._id, "EXPIRED", "FAILED", session); }); }
    catch (error) { console.error("Expired payment reservation cleanup failed."); }
    finally { await session.endSession(); }
  }
}

export default router;
