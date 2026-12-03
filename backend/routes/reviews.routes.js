import { Router } from "express";
import { body, param, query } from "express-validator";
import mongoose from "mongoose";
import { Book } from "../models/Book.js";
import { Order } from "../models/Order.js";
import { Review } from "../models/Review.js";
import { requireAuth, requireCsrf, requireRole } from "../middleware/auth.middleware.js";
import { validateRequest } from "../middleware/validation.middleware.js";
import { ApiError } from "../utils/ApiError.js";
import { successResponse } from "../utils/ApiResponse.js";
import { recordAudit } from "../utils/audit.js";

const router = Router();
const members = [requireAuth, requireRole("buyer", "seller")];
const admins = [requireAuth, requireRole("admin")];

function safeReview(review) {
  return {
    id: String(review._id), rating: review.rating, comment: review.comment,
    createdAt: review.createdAt, updatedAt: review.updatedAt,
    reviewer: review.userId && typeof review.userId === "object" ? { id: String(review.userId._id), displayName: review.userId.fullName } : undefined,
    book: review.bookId && typeof review.bookId === "object" ? { id: String(review.bookId._id), title: review.bookId.title } : undefined,
    isVisible: review.isVisible,
  };
}

async function recalculateRating(bookId, session) {
  let aggregate = Review.aggregate([
    { $match: { bookId: new mongoose.Types.ObjectId(bookId), isVisible: true } },
    { $group: { _id: "$bookId", average: { $avg: "$rating" }, count: { $sum: 1 } } },
  ]);
  if (session) aggregate = aggregate.session(session);
  const [rating] = await aggregate;
  await Book.updateOne({ _id: bookId }, { $set: { averageRating: rating?.average || 0, reviewCount: rating?.count || 0 }, $inc: { __v: 1 } }, { session });
}

async function requireVerifiedPurchase(userId, bookId, session) {
  const query = Order.findOne({
    userId,
    items: { $elemMatch: { bookId, fulfillmentStatus: { $in: ["delivered", "completed"] } } },
    $or: [{ paymentStatus: "PAID" }, { paymentMethod: "cod" }],
  });
  if (session) query.session(session);
  const order = await query;
  if (!order) throw new ApiError(403, "A delivered or completed order is required before reviewing this book.", "VERIFIED_PURCHASE_REQUIRED");
  return order;
}

router.get("/books/:bookId/reviews", validateRequest([
  param("bookId").isMongoId(), query("page").optional().isInt({ min: 1 }), query("limit").optional().isInt({ min: 1, max: 50 }),
]), async (req, res, next) => {
  try {
    if (!await Book.exists({ _id: req.params.bookId })) throw new ApiError(404, "Book not found.", "BOOK_NOT_FOUND");
    const page = Number(req.query.page || 1); const limit = Number(req.query.limit || 10); const filter = { bookId: req.params.bookId, isVisible: true };
    const [reviews, totalItems] = await Promise.all([
      Review.find(filter).populate("userId", "fullName").sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit), Review.countDocuments(filter),
    ]);
    return res.status(200).json({ success: true, data: reviews.map(safeReview), pagination: {
      page, limit, totalItems, totalPages: Math.ceil(totalItems / limit), hasNextPage: page * limit < totalItems, hasPreviousPage: page > 1,
    } });
  } catch (error) { return next(error); }
});

router.post("/books/:bookId/reviews", ...members, requireCsrf, validateRequest([
  param("bookId").isMongoId(), body("rating").isInt({ min: 1, max: 5 }), body("comment").optional().isString().trim().isLength({ max: 1000 }),
]), async (req, res, next) => {
  const session = await mongoose.startSession();
  try {
    let created;
    await session.withTransaction(async () => {
      const book = await Book.findById(req.params.bookId).session(session);
      if (!book) throw new ApiError(404, "Book not found.", "BOOK_NOT_FOUND");
      const order = await requireVerifiedPurchase(req.user._id, book._id, session);
      [created] = await Review.create([{
        userId: req.user._id, bookId: book._id, orderId: order._id,
        rating: Number(req.body.rating), comment: String(req.body.comment || "").trim(), isVisible: true,
      }], { session });
      await recalculateRating(book._id, session);
    });
    await created.populate("userId", "fullName");
    return successResponse(res, { review: safeReview(created) }, { status: 201, message: "Review submitted." });
  } catch (error) { return next(error); }
  finally { await session.endSession(); }
});

router.get("/admin/reviews", ...admins, validateRequest([
  query("page").optional().isInt({ min: 1 }), query("limit").optional().isInt({ min: 1, max: 50 }), query("isVisible").optional().isBoolean(),
]), async (req, res, next) => {
  try {
    const page = Number(req.query.page || 1); const limit = Number(req.query.limit || 12); const filter = {};
    if (req.query.isVisible !== undefined) filter.isVisible = req.query.isVisible === "true";
    const [reviews, totalItems] = await Promise.all([
      Review.find(filter).populate("userId", "fullName email").populate("bookId", "title").sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
      Review.countDocuments(filter),
    ]);
    return res.status(200).json({ success: true, data: reviews.map(safeReview), pagination: {
      page, limit, totalItems, totalPages: Math.ceil(totalItems / limit), hasNextPage: page * limit < totalItems, hasPreviousPage: page > 1,
    } });
  } catch (error) { return next(error); }
});

router.patch("/admin/reviews/:id/visibility", ...admins, requireCsrf, validateRequest([
  param("id").isMongoId(), body("isVisible").isBoolean(),
]), async (req, res, next) => {
  const session = await mongoose.startSession();
  try {
    let review;
    await session.withTransaction(async () => {
      review = await Review.findById(req.params.id).session(session);
      if (!review) throw new ApiError(404, "Review not found.", "REVIEW_NOT_FOUND");
      review.isVisible = req.body.isVisible;
      await review.save({ session });
      await recalculateRating(review.bookId, session);
    });
    await recordAudit({ actorId: req.user._id, action: "review.visibility.updated", resourceType: "review", resourceId: review._id, metadata: { isVisible: review.isVisible } });
    return successResponse(res, { review: safeReview(review) }, { message: "Review visibility updated." });
  } catch (error) { return next(error); }
  finally { await session.endSession(); }
});

router.patch("/reviews/:id", ...members, requireCsrf, validateRequest([
  param("id").isMongoId(), body("rating").optional().isInt({ min: 1, max: 5 }), body("comment").optional().isString().trim().isLength({ max: 1000 }),
]), async (req, res, next) => {
  const session = await mongoose.startSession();
  try {
    let review;
    await session.withTransaction(async () => {
      review = await Review.findById(req.params.id).session(session);
      if (!review || String(review.userId) !== req.user.id) throw new ApiError(404, "Review not found.", "REVIEW_NOT_FOUND");
      if (req.body.rating !== undefined) review.rating = Number(req.body.rating);
      if (req.body.comment !== undefined) review.comment = req.body.comment.trim();
      await review.save({ session });
      await recalculateRating(review.bookId, session);
    });
    await review.populate("userId", "fullName");
    return successResponse(res, { review: safeReview(review) }, { message: "Review updated." });
  } catch (error) { return next(error); }
  finally { await session.endSession(); }
});

router.delete("/reviews/:id", requireAuth, requireRole("buyer", "seller", "admin"), requireCsrf, validateRequest([param("id").isMongoId()]), async (req, res, next) => {
  const session = await mongoose.startSession();
  try {
    let deletedReview;
    await session.withTransaction(async () => {
      const review = await Review.findById(req.params.id).session(session);
      if (!review || (String(review.userId) !== req.user.id && req.user.role !== "admin")) throw new ApiError(404, "Review not found.", "REVIEW_NOT_FOUND");
      deletedReview = review;
      await review.deleteOne({ session });
      await recalculateRating(review.bookId, session);
    });
    return successResponse(res, { id: String(deletedReview._id) }, { message: "Review deleted." });
  } catch (error) { return next(error); }
  finally { await session.endSession(); }
});

export default router;
