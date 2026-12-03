import { Router } from "express";
import { body, param, query } from "express-validator";
import mongoose from "mongoose";
import { Category } from "../models/Category.js";
import { ImageAsset } from "../models/ImageAsset.js";
import { Listing } from "../models/Listing.js";
import { requireAuth, requireCsrf, requireRole } from "../middleware/auth.middleware.js";
import { validateRequest } from "../middleware/validation.middleware.js";
import { ApiError } from "../utils/ApiError.js";
import { successResponse } from "../utils/ApiResponse.js";
import { conditionLabel, gradeCondition } from "../utils/condition.js";
import { recordAudit } from "../utils/audit.js";

const router = Router();
const sellerOnly = [requireAuth, requireRole("seller")];
const adminOnly = [requireAuth, requireRole("admin")];
const gradeValues = ["like_new", "good", "fair", "unacceptable"];
const sortValues = ["price_asc", "price_desc", "newest", "oldest", "condition_desc", "title_asc"];
const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function publicListing(listing, { privateView = false } = {}) {
  const seller = listing.sellerId && typeof listing.sellerId === "object"
    ? { id: String(listing.sellerId._id), displayName: listing.sellerId.fullName }
    : null;
  const category = listing.categoryId && typeof listing.categoryId === "object"
    ? { id: String(listing.categoryId._id), name: listing.categoryId.name, slug: listing.categoryId.slug }
    : null;
  return {
    id: String(listing._id), title: listing.title, author: listing.author, description: listing.description,
    isbn: listing.isbn || "", category, priceMinor: listing.priceMinor, currency: listing.currency || "EGP",
    conditionDetails: listing.conditionDetails, conditionScore: listing.conditionScore,
    conditionGrade: listing.conditionGrade, conditionLabel: conditionLabel(listing.conditionGrade),
    damageDescription: listing.damageDescription || "",
    images: (listing.images || []).map(({ secureUrl, publicId, alt, assetId }) => ({
      secureUrl, publicId, alt: alt || listing.title, ...(privateView ? { assetId: String(assetId) } : {}),
    })),
    seller, status: listing.status,
    ...(privateView ? { rejectionReason: listing.rejectionReason || "", createdAt: listing.createdAt, updatedAt: listing.updatedAt } : {}),
    createdAt: listing.createdAt,
  };
}

function listingValidation({ admin = false } = {}) {
  return validateRequest([
    query("search").optional().isString().isLength({ max: 100 }),
    query("category").optional().isString().isLength({ max: 100 }),
    query("condition").optional().isIn(gradeValues),
    query("status").optional().isIn(["pending", "active", "rejected", "reserved", "sold", "inactive"]),
    query("minPrice").optional().isInt({ min: 0 }), query("maxPrice").optional().isInt({ min: 0 }),
    query("sort").optional().isIn(sortValues), query("page").optional().isInt({ min: 1 }),
    query("limit").optional().isInt({ min: 1, max: 50 }),
    ...(admin ? [query("sellerId").optional().isMongoId()] : []),
  ]);
}

async function listListings(req, { mode = "public" } = {}) {
  const page = Number(req.query.page || 1);
  const limit = Number(req.query.limit || 12);
  const filter = {};
  if (mode === "public") filter.status = "active";
  if (mode === "seller") filter.sellerId = req.user._id;
  if (mode === "admin" && req.query.status) filter.status = req.query.status;
  if (mode === "admin" && req.query.sellerId) filter.sellerId = req.query.sellerId;
  if (req.query.condition) filter.conditionGrade = req.query.condition;
  if (req.query.search) {
    const term = escapeRegex(String(req.query.search).trim().slice(0, 100));
    filter.$or = [{ title: { $regex: term, $options: "i" } }, { author: { $regex: term, $options: "i" } }, { isbn: { $regex: term, $options: "i" } }];
  }
  if (req.query.minPrice !== undefined || req.query.maxPrice !== undefined) {
    filter.priceMinor = {};
    if (req.query.minPrice !== undefined) filter.priceMinor.$gte = Number(req.query.minPrice);
    if (req.query.maxPrice !== undefined) filter.priceMinor.$lte = Number(req.query.maxPrice);
    if (filter.priceMinor.$gte !== undefined && filter.priceMinor.$lte !== undefined && filter.priceMinor.$gte > filter.priceMinor.$lte) {
      throw new ApiError(400, "Minimum price cannot exceed maximum price.", "INVALID_PRICE_RANGE");
    }
  }
  if (req.query.category) {
    const category = mongoose.isValidObjectId(req.query.category)
      ? await Category.findById(req.query.category)
      : await Category.findOne({ slug: String(req.query.category).toLowerCase() });
    if (!category || (mode === "public" && !category.isActive)) filter._id = { $exists: false };
    else filter.categoryId = category._id;
  }
  const sortMap = {
    price_asc: { priceMinor: 1, _id: 1 }, price_desc: { priceMinor: -1, _id: 1 },
    newest: { createdAt: -1 }, oldest: { createdAt: 1 }, condition_desc: { conditionScore: -1 }, title_asc: { title: 1 },
  };
  const sort = sortMap[req.query.sort] || sortMap.newest;
  const [items, totalItems] = await Promise.all([
    Listing.find(filter).populate("sellerId", "fullName").populate("categoryId", "name slug").sort(sort).skip((page - 1) * limit).limit(limit),
    Listing.countDocuments(filter),
  ]);
  return {
    data: items.map((item) => publicListing(item, { privateView: mode !== "public" })),
    pagination: { page, limit, totalItems, totalPages: Math.ceil(totalItems / limit), hasNextPage: page * limit < totalItems, hasPreviousPage: page > 1 },
  };
}

const listingRules = ({ partial = false } = {}) => validateRequest([
  body("title").if((_value, { req }) => !partial || req.body.title !== undefined).trim().isLength({ min: 1, max: 200 }),
  body("author").if((_value, { req }) => !partial || req.body.author !== undefined).trim().isLength({ min: 1, max: 160 }),
  body("description").if((_value, { req }) => !partial || req.body.description !== undefined).trim().isLength({ min: 1, max: 3000 }),
  body("categoryId").if((_value, { req }) => !partial || req.body.categoryId !== undefined).isMongoId(),
  body("priceMinor").if((_value, { req }) => !partial || req.body.priceMinor !== undefined).isInt({ min: 1 }),
  body("isbn").optional().isString().trim().isLength({ max: 20 }),
  body("damageDescription").optional().isString().trim().isLength({ max: 1000 }),
  body("conditionDetails").if((_value, { req }) => !partial || req.body.conditionDetails !== undefined).isObject(),
  ...["cover", "pages", "binding", "markings"].map((key) => body(`conditionDetails.${key}`).if((_value, { req }) => !partial || req.body.conditionDetails !== undefined).isFloat({ min: 0, max: 100 })),
  ...["missingPages", "severeDamage"].map((key) => body(`conditionDetails.${key}`).if((_value, { req }) => !partial || req.body.conditionDetails !== undefined).isBoolean()),
  body("images").if((_value, { req }) => !partial || req.body.images !== undefined).isArray({ min: 2, max: 6 }),
  body("images.*.assetId").if((_value, { req }) => req.body.images !== undefined).isMongoId(),
  body("images.*.alt").optional().isString().trim().isLength({ max: 160 }),
]);

function cleanCondition(input) {
  return {
    cover: Number(input.cover), pages: Number(input.pages), binding: Number(input.binding), markings: Number(input.markings),
    missingPages: input.missingPages === true || input.missingPages === "true",
    severeDamage: input.severeDamage === true || input.severeDamage === "true",
  };
}

async function assertActiveCategory(categoryId) {
  if (!await Category.exists({ _id: categoryId, isActive: true })) {
    throw new ApiError(400, "Choose an active category.", "CATEGORY_INVALID", [{ field: "categoryId", message: "Category is missing or inactive." }]);
  }
}

async function reserveImages(images, userId, listingId) {
  const ids = images.map((image) => image.assetId);
  if (new Set(ids.map(String)).size !== ids.length) throw new ApiError(400, "Each listing photo must be different.", "DUPLICATE_LISTING_IMAGE");
  const claimed = [];
  try {
    for (const id of ids) {
      const asset = await ImageAsset.findOneAndUpdate({ _id: id, uploaderId: userId, listingId: null }, { $set: { listingId } }, { returnDocument: "after" });
      if (!asset) throw new ApiError(409, "One or more photos are unavailable. Upload them again.", "IMAGE_UNAVAILABLE");
      claimed.push(asset);
    }
    return images.map((image, index) => ({
      assetId: claimed[index]._id, secureUrl: claimed[index].secureUrl, publicId: claimed[index].publicId,
      alt: String(image.alt || claimed[index].alt || "").trim().slice(0, 160),
    }));
  } catch (error) {
    if (claimed.length) await ImageAsset.updateMany({ _id: { $in: claimed.map((asset) => asset._id) }, listingId }, { $set: { listingId: null } });
    throw error;
  }
}

router.post("/listings/calculate-condition", ...sellerOnly, requireCsrf, validateRequest([
  body("conditionDetails").isObject(),
  ...["cover", "pages", "binding", "markings"].map((key) => body(`conditionDetails.${key}`).isFloat({ min: 0, max: 100 })),
  body("conditionDetails.missingPages").optional().isBoolean(), body("conditionDetails.severeDamage").optional().isBoolean(),
]), (req, res) => {
  const result = gradeCondition(cleanCondition(req.body.conditionDetails));
  return successResponse(res, { ...result, label: conditionLabel(result.grade), eligible: result.grade !== "unacceptable" });
});

router.get("/listings/my-listings", ...sellerOnly, listingValidation(), async (req, res, next) => {
  try { return res.status(200).json(await listListings(req, { mode: "seller" })); }
  catch (error) { return next(error); }
});

router.get("/admin/listings", ...adminOnly, listingValidation({ admin: true }), async (req, res, next) => {
  try { return res.status(200).json(await listListings(req, { mode: "admin" })); }
  catch (error) { return next(error); }
});

router.get("/listings", listingValidation(), async (req, res, next) => {
  try { return res.status(200).json(await listListings(req)); }
  catch (error) { return next(error); }
});

router.get("/listings/:id", validateRequest([param("id").isMongoId()]), async (req, res, next) => {
  try {
    const listing = await Listing.findOne({ _id: req.params.id, status: "active" }).populate("sellerId", "fullName").populate("categoryId", "name slug");
    if (!listing) throw new ApiError(404, "Listing not found.", "LISTING_NOT_FOUND");
    return successResponse(res, { listing: publicListing(listing) });
  } catch (error) { return next(error); }
});

router.post("/listings", ...sellerOnly, requireCsrf, listingRules(), async (req, res, next) => {
  let listingId;
  try {
    await assertActiveCategory(req.body.categoryId);
    const details = cleanCondition(req.body.conditionDetails);
    const condition = gradeCondition(details);
    if (condition.grade === "unacceptable") throw new ApiError(400, "This condition is below the marketplace minimum. Improve the book or choose another copy.", "LISTING_CONDITION_UNACCEPTABLE", [{ field: "conditionDetails", message: "Only Fair, Good, and Like New books can be listed." }]);
    listingId = new mongoose.Types.ObjectId();
    const images = await reserveImages(req.body.images, req.user._id, listingId);
    const [listing] = await Listing.create([{
      _id: listingId, sellerId: req.user._id, title: req.body.title, author: req.body.author, description: req.body.description,
      isbn: req.body.isbn || "", categoryId: req.body.categoryId, priceMinor: Number(req.body.priceMinor),
      conditionDetails: details, conditionScore: condition.score, conditionGrade: condition.grade,
      damageDescription: req.body.damageDescription || "", images, status: "pending",
    }]);
    await listing.populate([{ path: "sellerId", select: "fullName" }, { path: "categoryId", select: "name slug" }]);
    return successResponse(res, { listing: publicListing(listing, { privateView: true }) }, { status: 201, message: "Listing submitted for review." });
  } catch (error) {
    if (listingId) await ImageAsset.updateMany({ listingId }, { $set: { listingId: null } }).catch(() => {});
    return next(error);
  }
});

router.patch("/listings/:id", ...sellerOnly, requireCsrf, validateRequest([param("id").isMongoId()]), listingRules({ partial: true }), async (req, res, next) => {
  let listing;
  let claimedListingId;
  let originalImageIds = [];
  try {
    listing = await Listing.findOne({ _id: req.params.id, sellerId: req.user._id });
    if (!listing) throw new ApiError(404, "Listing not found.", "LISTING_NOT_FOUND");
    if (["reserved", "sold", "inactive"].includes(listing.status)) throw new ApiError(409, "This listing can no longer be edited.", "LISTING_NOT_EDITABLE");
    originalImageIds = listing.images.map((image) => image.assetId);
    const updates = {};
    for (const key of ["title", "author", "description", "isbn", "categoryId", "priceMinor", "damageDescription"]) if (req.body[key] !== undefined) updates[key] = req.body[key];
    if (updates.categoryId) await assertActiveCategory(updates.categoryId);
    if (req.body.conditionDetails) {
      const details = cleanCondition({ ...listing.conditionDetails.toObject(), ...req.body.conditionDetails });
      const condition = gradeCondition(details);
      if (condition.grade === "unacceptable") throw new ApiError(400, "This condition is below the marketplace minimum.", "LISTING_CONDITION_UNACCEPTABLE");
      Object.assign(updates, { conditionDetails: details, conditionScore: condition.score, conditionGrade: condition.grade });
    }
    let nextImages = listing.images;
    if (req.body.images) {
      claimedListingId = listing._id;
      nextImages = await reserveImages(req.body.images, req.user._id, claimedListingId);
      updates.images = nextImages;
    }
    Object.assign(listing, updates, { status: "pending", rejectionReason: "" });
    await listing.save();
    if (req.body.images) {
      const nextIds = new Set(nextImages.map((image) => String(image.assetId)));
      const releaseIds = originalImageIds.filter((id) => !nextIds.has(String(id)));
      if (releaseIds.length) await ImageAsset.updateMany({ _id: { $in: releaseIds }, listingId: listing._id }, { $set: { listingId: null } });
    }
    await listing.populate([{ path: "sellerId", select: "fullName" }, { path: "categoryId", select: "name slug" }]);
    return successResponse(res, { listing: publicListing(listing, { privateView: true }) }, { message: "Listing updated and submitted for review." });
  } catch (error) {
    if (claimedListingId && req.body.images) {
      await ImageAsset.updateMany({ listingId: claimedListingId, _id: { $nin: originalImageIds } }, { $set: { listingId: null } }).catch(() => {});
    }
    return next(error);
  }
});

router.delete("/listings/:id", ...sellerOnly, requireCsrf, validateRequest([param("id").isMongoId()]), async (req, res, next) => {
  try {
    const listing = await Listing.findOne({ _id: req.params.id, sellerId: req.user._id });
    if (!listing) throw new ApiError(404, "Listing not found.", "LISTING_NOT_FOUND");
    if (["reserved", "sold"].includes(listing.status)) throw new ApiError(409, "Reserved or sold listings cannot be deactivated.", "LISTING_NOT_DEACTIVATABLE");
    listing.status = "inactive";
    await listing.save();
    return successResponse(res, { id: listing.id, status: listing.status }, { message: "Listing deactivated." });
  } catch (error) { return next(error); }
});

router.patch("/admin/listings/:id/approve", ...adminOnly, requireCsrf, validateRequest([param("id").isMongoId()]), async (req, res, next) => {
  try {
    const listing = await Listing.findById(req.params.id);
    if (!listing) throw new ApiError(404, "Listing not found.", "LISTING_NOT_FOUND");
    if (listing.status !== "pending") throw new ApiError(409, "Only pending listings can be approved.", "LISTING_STATUS_CONFLICT");
    if (listing.conditionGrade === "unacceptable" || listing.images.length < 2) throw new ApiError(409, "This listing does not meet marketplace requirements.", "LISTING_NOT_APPROVABLE");
    await assertActiveCategory(listing.categoryId);
    listing.status = "active";
    listing.rejectionReason = "";
    await listing.save();
    await recordAudit({ actorId: req.user._id, action: "listing.approved", resourceType: "listing", resourceId: listing._id });
    return successResponse(res, { id: listing.id, status: listing.status }, { message: "Listing approved and published." });
  } catch (error) { return next(error); }
});

router.patch("/admin/listings/:id/reject", ...adminOnly, requireCsrf, validateRequest([
  param("id").isMongoId(), body("rejectionReason").trim().isLength({ min: 3, max: 1000 }),
]), async (req, res, next) => {
  try {
    const listing = await Listing.findById(req.params.id);
    if (!listing) throw new ApiError(404, "Listing not found.", "LISTING_NOT_FOUND");
    if (listing.status !== "pending") throw new ApiError(409, "Only pending listings can be rejected.", "LISTING_STATUS_CONFLICT");
    listing.status = "rejected";
    listing.rejectionReason = req.body.rejectionReason;
    await listing.save();
    await recordAudit({ actorId: req.user._id, action: "listing.rejected", resourceType: "listing", resourceId: listing._id });
    return successResponse(res, { id: listing.id, status: listing.status, rejectionReason: listing.rejectionReason }, { message: "Listing rejected." });
  } catch (error) { return next(error); }
});

export default router;
