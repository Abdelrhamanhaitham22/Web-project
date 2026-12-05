import { Router } from "express";
import { param } from "express-validator";
import { Book } from "../models/Book.js";
import { DigitalAsset } from "../models/DigitalAsset.js";
import { Order } from "../models/Order.js";
import { requireAuth, requireRole } from "../middleware/auth.middleware.js";
import { validateRequest } from "../middleware/validation.middleware.js";
import { ApiError } from "../utils/ApiError.js";
import { successResponse } from "../utils/ApiResponse.js";

const router = Router();
const memberOnly = [requireAuth, requireRole("buyer", "seller")];

async function sendBookPdf(req, res, next, { download = false } = {}) {
  try {
    const book = await Book.findOne({ _id: req.params.bookId, format: "digital", isActive: true }).select("+digitalAssetId title");
    if (!book?.digitalAssetId) throw new ApiError(404, "Digital file is unavailable.", "DIGITAL_ASSET_NOT_FOUND");
    const asset = await DigitalAsset.findById(book.digitalAssetId).select("+storagePath originalName");
    if (!asset) throw new ApiError(404, "Digital file is unavailable.", "DIGITAL_ASSET_NOT_FOUND");
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (download) return res.download(asset.storagePath, asset.originalName, (error) => { if (error && !res.headersSent) next(error); });
    res.setHeader("Content-Disposition", "inline; filename=\"ReChapter-book.pdf\"");
    return res.sendFile(asset.storagePath, (error) => { if (error && !res.headersSent) next(error); });
  } catch (error) { return next(error); }
}

router.get("/library", ...memberOnly, async (req, res, next) => {
  try {
    const orders = await Order.find({
      userId: req.user._id, paymentStatus: "PAID", status: { $nin: ["CANCELLED", "EXPIRED"] },
      items: { $elemMatch: { format: "digital", bookId: { $ne: null } } },
    }).sort({ createdAt: -1 });
    const found = new Set(); const items = [];
    for (const order of orders) for (const item of order.items) {
      if (item.format !== "digital" || !item.bookId || found.has(String(item.bookId))) continue;
      found.add(String(item.bookId));
      const book = await Book.findById(item.bookId).select("title author language images");
      if (book) items.push({ bookId: book.id, title: book.title, author: book.author, language: book.language, image: book.images[0] || null, purchasedAt: order.createdAt });
    }
    return successResponse(res, { items });
  } catch (error) { return next(error); }
});

router.get("/library/:bookId/read", ...memberOnly, validateRequest([param("bookId").isMongoId()]), async (req, res, next) => {
  try {
    const entitlement = await Order.exists({
      userId: req.user._id, paymentStatus: "PAID", status: { $nin: ["CANCELLED", "EXPIRED"] },
      items: { $elemMatch: { bookId: req.params.bookId, format: "digital" } },
    });
    if (!entitlement) throw new ApiError(403, "A paid digital-book purchase is required.", "DIGITAL_PURCHASE_REQUIRED");
    const book = await Book.findOne({ _id: req.params.bookId, format: "digital" }).select("+digitalAssetId");
    if (!book?.digitalAssetId) throw new ApiError(404, "Digital file is unavailable.", "DIGITAL_ASSET_NOT_FOUND");
    const asset = await DigitalAsset.findById(book.digitalAssetId).select("+storagePath");
    if (!asset) throw new ApiError(404, "Digital file is unavailable.", "DIGITAL_ASSET_NOT_FOUND");
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Disposition", "inline; filename=\"ReChapter-book.pdf\"");
    return res.sendFile(asset.storagePath, (error) => { if (error && !res.headersSent) next(error); });
  } catch (error) { return next(error); }
});

router.get("/books/:bookId/read", validateRequest([param("bookId").isMongoId()]), (req, res, next) => sendBookPdf(req, res, next));
router.get("/books/:bookId/download", validateRequest([param("bookId").isMongoId()]), (req, res, next) => sendBookPdf(req, res, next, { download: true }));

router.get("/library/:bookId/download", ...memberOnly, validateRequest([param("bookId").isMongoId()]), async (req, res, next) => {
  try {
    const entitlement = await Order.exists({
      userId: req.user._id, paymentStatus: "PAID", status: { $nin: ["CANCELLED", "EXPIRED"] },
      items: { $elemMatch: { bookId: req.params.bookId, format: "digital" } },
    });
    if (!entitlement) throw new ApiError(403, "A paid digital-book purchase is required.", "DIGITAL_PURCHASE_REQUIRED");
    const book = await Book.findOne({ _id: req.params.bookId, format: "digital" }).select("+digitalAssetId title");
    if (!book?.digitalAssetId) throw new ApiError(404, "Digital file is unavailable.", "DIGITAL_ASSET_NOT_FOUND");
    const asset = await DigitalAsset.findById(book.digitalAssetId).select("+storagePath originalName");
    if (!asset) throw new ApiError(404, "Digital file is unavailable.", "DIGITAL_ASSET_NOT_FOUND");
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("X-Content-Type-Options", "nosniff");
    return res.download(asset.storagePath, asset.originalName, (error) => { if (error && !res.headersSent) next(error); });
  } catch (error) { return next(error); }
});

export default router;
