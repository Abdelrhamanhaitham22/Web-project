import { Router } from "express";
import { param } from "express-validator";
import { Book } from "../models/Book.js";
import { DigitalAsset } from "../models/DigitalAsset.js";
import { validateRequest } from "../middleware/validation.middleware.js";
import { ApiError } from "../utils/ApiError.js";

const router = Router();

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

router.get("/books/:bookId/read", validateRequest([param("bookId").isMongoId()]), (req, res, next) => sendBookPdf(req, res, next));
router.get("/books/:bookId/download", validateRequest([param("bookId").isMongoId()]), (req, res, next) => sendBookPdf(req, res, next, { download: true }));

export default router;
