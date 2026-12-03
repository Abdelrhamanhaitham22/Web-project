import { Router } from "express";
import { randomUUID } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { basename, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { param } from "express-validator";
import { requireAuth, requireCsrf, requireRole } from "../middleware/auth.middleware.js";
import { validateRequest } from "../middleware/validation.middleware.js";
import { ImageAsset } from "../models/ImageAsset.js";
import { Listing } from "../models/Listing.js";
import { Book } from "../models/Book.js";
import { DigitalAsset } from "../models/DigitalAsset.js";
import { ApiError } from "../utils/ApiError.js";
import { successResponse } from "../utils/ApiResponse.js";

const router = Router();
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../frontend/uploads/listings");
const digitalRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../uploads/digital");
const maxImageBytes = 5 * 1024 * 1024;
const maxRequestBytes = 32 * 1024 * 1024;

async function parseForm(req, maxBytes = maxRequestBytes) {
  if (!req.is("multipart/form-data")) throw new ApiError(415, "Upload images as multipart/form-data.", "UNSUPPORTED_MEDIA_TYPE");
  if (Number(req.get("content-length") || 0) > maxBytes) throw new ApiError(413, "The upload is too large.", "UPLOAD_TOO_LARGE");
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) throw new ApiError(413, "The upload is too large.", "UPLOAD_TOO_LARGE");
    chunks.push(chunk);
  }
  try {
    const request = new Request("http://localhost/upload", {
      method: "POST",
      headers: { "content-type": req.get("content-type") },
      body: Buffer.concat(chunks),
    });
    return await request.formData();
  } catch {
    throw new ApiError(400, "The multipart upload could not be read.", "INVALID_MULTIPART_FORM");
  }
}

function sniffImage(buffer) {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return { type: "image/jpeg", extension: "jpg" };
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return { type: "image/png", extension: "png" };
  if (buffer.length >= 12 && buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP") return { type: "image/webp", extension: "webp" };
  return null;
}

router.post("/uploads/images", requireAuth, requireRole("seller", "admin"), requireCsrf, async (req, res, next) => {
  const savedPaths = [];
  try {
    const form = await parseForm(req);
    const files = form.getAll("images").filter((entry) => typeof entry?.arrayBuffer === "function");
    if (files.length < 1 || files.length > 6 || form.getAll("images").length !== files.length) {
      throw new ApiError(400, "Choose between 1 and 6 image files.", "IMAGE_COUNT_INVALID", [{ field: "images", message: "Choose 1–6 photos." }]);
    }
    await mkdir(root, { recursive: true });
    const assets = [];
    for (const file of files) {
      if (!file.size || file.size > maxImageBytes) throw new ApiError(413, "Each image must be 5 MB or smaller.", "IMAGE_SIZE_INVALID");
      const buffer = Buffer.from(await file.arrayBuffer());
      const imageType = sniffImage(buffer);
      if (!imageType) throw new ApiError(415, "Use a valid JPG, PNG, or WebP image.", "IMAGE_TYPE_INVALID");
      const publicId = randomUUID();
      const filename = `${publicId}.${imageType.extension}`;
      const storagePath = resolve(root, filename);
      await writeFile(storagePath, buffer, { flag: "wx" });
      savedPaths.push(storagePath);
      assets.push({
        uploaderId: req.user._id,
        publicId,
        secureUrl: `/uploads/listings/${filename}`,
        storagePath,
        contentType: imageType.type,
        sizeBytes: buffer.length,
        alt: String(form.get("alt") || "").trim().slice(0, 160),
      });
    }
    const created = await ImageAsset.insertMany(assets);
    return successResponse(res, { images: created.map((asset) => ({
      id: asset.id, assetId: asset.id, secureUrl: asset.secureUrl, publicId: asset.publicId, alt: asset.alt,
    })) }, { status: 201, message: "Images uploaded." });
  } catch (error) {
    await Promise.all(savedPaths.map((path) => unlink(path).catch(() => {})));
    return next(error);
  }
});

router.post("/uploads/digital", requireAuth, requireRole("admin"), requireCsrf, async (req, res, next) => {
  let storagePath;
  try {
    const form = await parseForm(req, 52 * 1024 * 1024);
    const file = form.get("file");
    if (!file || typeof file.arrayBuffer !== "function") throw new ApiError(400, "Choose a PDF file.", "DIGITAL_FILE_REQUIRED");
    if (!file.size || file.size > 50 * 1024 * 1024) throw new ApiError(413, "Digital PDF files must be 50 MB or smaller.", "DIGITAL_FILE_TOO_LARGE");
    const content = Buffer.from(await file.arrayBuffer());
    if (content.toString("ascii", 0, 5) !== "%PDF-") throw new ApiError(415, "Upload a valid PDF file.", "DIGITAL_FILE_TYPE_INVALID");
    await mkdir(digitalRoot, { recursive: true });
    storagePath = resolve(digitalRoot, `${randomUUID()}.pdf`);
    await writeFile(storagePath, content, { flag: "wx" });
    const safeName = basename(String(file.name || "book.pdf")).replace(/[^a-zA-Z0-9._ -]/g, "_").slice(0, 200) || "book.pdf";
    const asset = await DigitalAsset.create({ uploadedBy: req.user._id, originalName: safeName, storagePath, sizeBytes: content.length });
    return successResponse(res, { asset: { id: asset.id, originalName: asset.originalName, sizeBytes: asset.sizeBytes } }, { status: 201, message: "Digital asset uploaded." });
  } catch (error) {
    if (storagePath) await unlink(storagePath).catch(() => {});
    return next(error);
  }
});

router.delete("/uploads/digital/:id", requireAuth, requireRole("admin"), requireCsrf, validateRequest([param("id").isMongoId()]), async (req, res, next) => {
  try {
    const asset = await DigitalAsset.findById(req.params.id).select("+storagePath");
    if (!asset) throw new ApiError(404, "Digital asset not found.", "DIGITAL_ASSET_NOT_FOUND");
    if (asset.bookId || await Book.exists({ digitalAssetId: asset._id })) throw new ApiError(409, "This file belongs to a book.", "DIGITAL_ASSET_IN_USE");
    await unlink(asset.storagePath).catch((error) => { if (error.code !== "ENOENT") throw error; });
    await asset.deleteOne();
    return successResponse(res, { id: asset.id }, { message: "Digital asset deleted." });
  } catch (error) { return next(error); }
});

router.delete("/uploads/images/:id", requireAuth, requireRole("seller", "admin"), requireCsrf, validateRequest([
  param("id").isMongoId(),
]), async (req, res, next) => {
  try {
    const asset = await ImageAsset.findById(req.params.id);
    if (!asset) throw new ApiError(404, "Image not found.", "IMAGE_NOT_FOUND");
    if (req.user.role !== "admin" && String(asset.uploaderId) !== req.user.id) throw new ApiError(403, "You cannot remove this image.", "IMAGE_FORBIDDEN");
    if (asset.listingId || await Listing.exists({ "images.assetId": asset._id }) || await Book.exists({ "images.publicId": asset.publicId })) {
      throw new ApiError(409, "This image is attached to a book or listing.", "IMAGE_IN_USE");
    }
    await unlink(asset.storagePath).catch((error) => { if (error.code !== "ENOENT") throw error; });
    await asset.deleteOne();
    return successResponse(res, { id: asset.id }, { message: "Image deleted." });
  } catch (error) { return next(error); }
});

export default router;
