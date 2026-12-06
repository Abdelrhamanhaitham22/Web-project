import { Router } from "express";
import { body, param, query } from "express-validator";
import mongoose from "mongoose";
import { Book } from "../models/Book.js";
import { Listing } from "../models/Listing.js";
import { DigitalAsset } from "../models/DigitalAsset.js";
import { Category } from "../models/Category.js";
import { requireAuth, requireCsrf, requireRole } from "../middleware/auth.middleware.js";
import { validateRequest } from "../middleware/validation.middleware.js";
import { ApiError } from "../utils/ApiError.js";
import { successResponse } from "../utils/ApiResponse.js";
import { recordAudit } from "../utils/audit.js";

const router = Router();
const adminOnly = [requireAuth, requireRole("admin")];
const sortValues = ["price_asc", "price_desc", "newest", "oldest", "rating_desc", "title_asc"];
const bookFields = ["title", "author", "description", "language", "categoryId", "format", "priceMinor", "stock", "isbn", "publisher", "publicationDate", "images", "featured", "isActive", "digitalAssetId"];
const categoryFields = ["name", "slug", "description", "image", "isActive"];
const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function publicCategory(category) {
  if (!category) return null;
  return { id: category.id || String(category._id), name: category.name, slug: category.slug };
}

export function publicBook(book) {
  const category = book.categoryId && typeof book.categoryId === "object" && book.categoryId.name
    ? publicCategory(book.categoryId)
    : null;
  const images = (book.images || []).map((image) => ({
    secureUrl: image.secureUrl,
    alt: image.alt || book.title + " cover",
  }));
  return {
    id: book.id || String(book._id),
    title: book.title,
    author: book.author,
    description: book.description,
    language: book.language,
    category,
    format: book.format,
    priceMinor: book.format === "digital" ? 0 : book.priceMinor,
    currency: "EGP",
    stock: book.format === "physical" ? book.stock : null,
    availableStock: book.format === "physical" ? Math.max(0, book.stock - book.reservedStock) : null,
    inStock: book.format === "digital" || book.stock > book.reservedStock,
    isbn: book.isbn || null,
    publisher: book.publisher || "",
    publicationDate: book.publicationDate || null,
    images,
    image: images[0] || null,
    averageRating: book.averageRating,
    reviewCount: book.reviewCount,
    featured: book.featured,
    isActive: book.isActive,
    createdAt: book.createdAt,
    updatedAt: book.updatedAt,
  };
}

function publicCategoryRecord(category) {
  return {
    id: category.id || String(category._id),
    name: category.name,
    slug: category.slug,
    description: category.description || "",
    image: category.image || "",
    isActive: category.isActive,
    createdAt: category.createdAt,
    updatedAt: category.updatedAt,
  };
}

function listValidation({ admin = false } = {}) {
  return validateRequest([
    query("search").optional().isString().isLength({ max: 100 }),
    query("category").optional().isString().isLength({ max: 100 }),
    query("minPrice").optional().isInt({ min: 0 }),
    query("maxPrice").optional().isInt({ min: 0 }),
    query("format").optional().isIn(["physical", "digital"]),
    query("minRating").optional().isFloat({ min: 0, max: 5 }),
    query("inStock").optional().isBoolean(),
    query("featured").optional().isBoolean(),
    query("isActive").optional().isBoolean(),
    query("sort").optional().isIn(sortValues),
    query("page").optional().isInt({ min: 1 }),
    query("limit").optional().isInt({ min: 1, max: 50 }),
  ]);
}

async function findBooks(req, { admin = false, featuredOnly = false } = {}) {
  const page = Number(req.query.page || 1);
  const limit = Number(req.query.limit || 12);
  const filter = {};
  if (!admin) filter.isActive = true;
  else if (req.query.isActive !== undefined) filter.isActive = req.query.isActive === "true";
  if (featuredOnly) filter.featured = true;
  if (req.query.featured !== undefined) filter.featured = req.query.featured === "true";
  if (req.query.format) filter.format = req.query.format;
  if (req.query.minRating !== undefined) filter.averageRating = { $gte: Number(req.query.minRating) };
  if (req.query.inStock === "true") filter.$or = [{ format: "digital" }, { $expr: { $gt: ["$stock", "$reservedStock"] } }];
  if (req.query.inStock === "false") {
    filter.$and = [...(filter.$and || []), { format: "physical", $expr: { $lte: ["$stock", "$reservedStock"] } }];
  }
  if (req.query.minPrice !== undefined && req.query.maxPrice !== undefined && Number(req.query.minPrice) > Number(req.query.maxPrice)) {
    throw new ApiError(400, "Minimum price cannot exceed maximum price.", "INVALID_PRICE_RANGE");
  }
  if (req.query.search) {
    const term = escapeRegex(req.query.search.trim().slice(0, 100));
    filter.$and = [...(filter.$and || []), { $or: [
      { title: { $regex: term, $options: "i" } },
      { author: { $regex: term, $options: "i" } },
      { isbn: { $regex: term, $options: "i" } },
    ] }];
  }
  if (req.query.minPrice !== undefined || req.query.maxPrice !== undefined) {
    filter.priceMinor = {};
    if (req.query.minPrice !== undefined) filter.priceMinor.$gte = Number(req.query.minPrice);
    if (req.query.maxPrice !== undefined) filter.priceMinor.$lte = Number(req.query.maxPrice);
  }
  if (req.query.category) {
    let category = null;
    if (mongoose.isValidObjectId(req.query.category)) category = await Category.findById(req.query.category);
    else category = await Category.findOne({ slug: req.query.category.trim().toLowerCase() });
    if (!category || (!admin && !category.isActive)) filter._id = { $exists: false };
    else filter.categoryId = category._id;
  }

  const sortMap = {
    price_asc: { priceMinor: 1, _id: 1 }, price_desc: { priceMinor: -1, _id: 1 },
    newest: { createdAt: -1 }, oldest: { createdAt: 1 },
    rating_desc: { averageRating: -1, reviewCount: -1, createdAt: -1 }, title_asc: { title: 1 },
  };
  const sort = sortMap[req.query.sort] || sortMap.newest;
  let books; let totalItems;
  if (admin) {
    [books, totalItems] = await Promise.all([
      Book.find(filter).populate("categoryId", "name slug").sort(sort).skip((page - 1) * limit).limit(limit),
      Book.countDocuments(filter),
    ]);
  } else {
    // Apply price bounds after edition grouping so a free digital edition cannot
    // make an over-budget physical edition appear in the catalog.
    const priceFilter = filter.priceMinor;
    delete filter.priceMinor;
    const groupedCatalog = [
      { $match: filter },
      { $addFields: {
        _formatPriority: { $cond: [{ $eq: ["$format", "physical"] }, 0, 1] },
        _coverPriority: { $cond: [{ $gt: [{ $size: { $ifNull: ["$images", []] } }, 0] }, 0, 1] },
      } },
      { $sort: { _formatPriority: 1, _coverPriority: 1, ...sort, _id: 1 } },
      { $group: { _id: { title: { $toLower: "$title" }, author: { $toLower: "$author" } }, book: { $first: "$$ROOT" } } },
      { $replaceRoot: { newRoot: "$book" } },
      ...(priceFilter ? [{ $match: { priceMinor: priceFilter } }] : []),
      { $sort: sort },
    ];
    const [selected, totals] = await Promise.all([
      Book.aggregate([...groupedCatalog, { $skip: (page - 1) * limit }, { $limit: limit }, { $project: { _id: 1 } }]),
      Book.aggregate([...groupedCatalog, { $count: "totalItems" }]),
    ]);
    const selectedBooks = await Book.find({ _id: { $in: selected.map((entry) => entry._id) } }).populate("categoryId", "name slug");
    const byId = new Map(selectedBooks.map((book) => [String(book._id), book]));
    books = selected.map((entry) => byId.get(String(entry._id))).filter(Boolean);
    totalItems = totals[0]?.totalItems || 0;
  }
  return {
    data: books.map(publicBook),
    pagination: { page, limit, totalItems, totalPages: Math.ceil(totalItems / limit), hasNextPage: page * limit < totalItems, hasPreviousPage: page > 1 },
  };
}

function validateBookBody({ partial = false } = {}) {
  const rules = [
    body("title").if((_value, { req }) => !partial || req.body.title !== undefined).trim().isLength({ min: 1, max: 200 }),
    body("author").if((_value, { req }) => !partial || req.body.author !== undefined).trim().isLength({ min: 1, max: 160 }),
    body("description").if((_value, { req }) => !partial || req.body.description !== undefined).trim().isLength({ min: 1, max: 5000 }),
    body("language").if((_value, { req }) => !partial || req.body.language !== undefined).trim().isLength({ min: 1, max: 80 }),
    body("categoryId").if((_value, { req }) => !partial || req.body.categoryId !== undefined).isMongoId(),
    body("format").if((_value, { req }) => !partial || req.body.format !== undefined).isIn(["physical", "digital"]),
    body("priceMinor").if((_value, { req }) => !partial || req.body.priceMinor !== undefined).isInt({ min: 0 }),
    body("stock").optional().isInt({ min: 0 }),
    body("isbn").optional({ values: "falsy" }).isString().trim().isLength({ max: 20 }),
    body("publisher").optional().isString().trim().isLength({ max: 160 }),
    body("publicationDate").optional({ values: "falsy" }).isISO8601().toDate(),
    body("images").optional().isArray({ max: 5 }),
    body("images.*.secureUrl").optional().isString().custom((value) => {
      const isUploadedImage = /^\/uploads\/listings\/[0-9a-f-]+\.(?:jpg|png|webp)$/i.test(value);
      let isHttpsImage = false;
      try { isHttpsImage = new URL(value).protocol === "https:"; } catch {}
      if (!isUploadedImage && !isHttpsImage) throw new Error("Use an uploaded image or a valid HTTPS image URL.");
      return true;
    }),
    body("images.*.publicId").optional().isString().trim().isLength({ max: 200 }),
    body("images.*.alt").optional().isString().trim().isLength({ max: 160 }),
    body("digitalAssetId").optional().isMongoId(),
    body("featured").optional().isBoolean(),
    body("isActive").optional().isBoolean(),
  ];
  return validateRequest(rules);
}

function pickFields(source, fields) {
  return Object.fromEntries(fields.filter((field) => source[field] !== undefined).map((field) => [field, source[field]]));
}

async function validateCategoryReference(categoryId) {
  const category = await Category.findOne({ _id: categoryId, isActive: true });
  if (!category) throw new ApiError(400, "Select an active category.", "CATEGORY_INVALID", [{ field: "categoryId", message: "Category is missing or inactive." }]);
}

function validateCategoryBody({ partial = false } = {}) {
  return validateRequest([
    body("name").if((_value, { req }) => !partial || req.body.name !== undefined).trim().isLength({ min: 2, max: 80 }),
    body("slug").if((_value, { req }) => !partial || req.body.slug !== undefined).trim().matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/i).isLength({ max: 100 }),
    body("description").optional().isString().trim().isLength({ max: 500 }),
    body("image").optional().isString().trim().isLength({ max: 500 }),
    body("isActive").optional().isBoolean(),
  ]);
}

router.get("/books", listValidation(), async (req, res, next) => {
  try {
    const result = await findBooks(req);
    return res.status(200).json({ success: true, ...result });
  } catch (error) { return next(error); }
});

router.get("/books/featured", listValidation(), async (req, res, next) => {
  try {
    const result = await findBooks(req, { featuredOnly: true });
    return res.status(200).json({ success: true, ...result });
  } catch (error) { return next(error); }
});

router.get("/books/:id/related", validateRequest([param("id").isMongoId()]), async (req, res, next) => {
  try {
    const book = await Book.findOne({ _id: req.params.id, isActive: true }).select("categoryId");
    if (!book) throw new ApiError(404, "Book not found.", "BOOK_NOT_FOUND");
    const related = await Book.find({ isActive: true, categoryId: book.categoryId, _id: { $ne: book._id } })
      .populate("categoryId", "name slug").sort({ createdAt: -1 }).limit(40);
    const unique = new Map();
    for (const candidate of related) {
      const key = `${candidate.title.trim().toLocaleLowerCase()}|${candidate.author.trim().toLocaleLowerCase()}`;
      const current = unique.get(key);
      if (!current || (!current.images.length && candidate.images.length) || (candidate.format === "physical" && current.format === "digital")) unique.set(key, candidate);
    }
    return successResponse(res, { books: [...unique.values()].slice(0, 4).map(publicBook) });
  } catch (error) { return next(error); }
});

router.get("/books/:id/editions", validateRequest([param("id").isMongoId()]), async (req, res, next) => {
  try {
    const book = await Book.findOne({ _id: req.params.id, isActive: true });
    if (!book) throw new ApiError(404, "Book not found.", "BOOK_NOT_FOUND");
    const editions = await Book.find({
      isActive: true,
      title: { $regex: `^${escapeRegex(book.title)}$`, $options: "i" },
      author: { $regex: `^${escapeRegex(book.author)}$`, $options: "i" },
    }).populate("categoryId", "name slug").sort({ format: 1, createdAt: 1 });
    const onePerFormat = new Map();
    for (const edition of editions) {
      const current = onePerFormat.get(edition.format);
      if (!current || (!current.images.length && edition.images.length)) onePerFormat.set(edition.format, edition);
    }
    return successResponse(res, { editions: [...onePerFormat.values()].map(publicBook) });
  } catch (error) { return next(error); }
});

router.get("/books/:id", validateRequest([param("id").isMongoId()]), async (req, res, next) => {
  try {
    const book = await Book.findOne({ _id: req.params.id, isActive: true }).populate("categoryId", "name slug");
    if (!book) throw new ApiError(404, "Book not found.", "BOOK_NOT_FOUND");
    return successResponse(res, { book: publicBook(book) });
  } catch (error) { return next(error); }
});

router.get("/admin/books", ...adminOnly, listValidation({ admin: true }), async (req, res, next) => {
  try {
    const result = await findBooks(req, { admin: true });
    return res.status(200).json({ success: true, ...result });
  } catch (error) { return next(error); }
});

router.post("/books/bundle", ...adminOnly, requireCsrf, validateBookBody(), validateRequest([
  body("formats").isArray({ min: 1, max: 2 }).custom((formats) => Array.isArray(formats) && formats.every((format) => ["physical", "digital"].includes(format)) && new Set(formats).size === formats.length),
  body("physicalPriceMinor").if((_value, { req }) => req.body.formats?.includes("physical")).isInt({ min: 1 }),
  body("physicalStock").if((_value, { req }) => req.body.formats?.includes("physical")).isInt({ min: 0 }),
]), async (req, res, next) => {
  const createdBooks = [];
  try {
    const { formats } = req.body;
    const input = pickFields(req.body, bookFields);
    if (input.isbn === "") delete input.isbn;
    const existingFormats = await Book.find({
      isActive: true,
      title: { $regex: `^${escapeRegex(input.title)}$`, $options: "i" },
      author: { $regex: `^${escapeRegex(input.author)}$`, $options: "i" },
      format: { $in: formats },
    }).select("format");
    if (existingFormats.length) {
      const foundFormats = [...new Set(existingFormats.map((edition) => edition.format))].join(" and ");
      throw new ApiError(409, `An active ${foundFormats} edition already exists for this title. Edit it in the admin book list instead of adding it again.`, "BOOK_EDITION_ALREADY_EXISTS");
    }
    if (formats.includes("digital") && (!input.digitalAssetId || !await DigitalAsset.exists({ _id: input.digitalAssetId, bookId: null }))) {
      throw new ApiError(400, "A digital edition needs an unassigned PDF asset.", "DIGITAL_ASSET_REQUIRED");
    }
    if (!formats.includes("digital")) delete input.digitalAssetId;
    await validateCategoryReference(input.categoryId);

    const { digitalAssetId, isbn, ...sharedInput } = input;
    const records = formats.map((format) => ({
      ...sharedInput,
      ...(isbn && (format === "physical" || !formats.includes("physical")) ? { isbn } : {}),
      ...(format === "digital" && digitalAssetId ? { digitalAssetId } : {}),
      format,
      priceMinor: format === "digital" ? 0 : Number(req.body.physicalPriceMinor),
      stock: format === "digital" ? 0 : Number(req.body.physicalStock),
    }));
    createdBooks.push(...await Book.create(records));

    if (formats.includes("digital")) {
      const digitalBook = createdBooks.find((book) => book.format === "digital");
      const linked = await DigitalAsset.updateOne({ _id: input.digitalAssetId, bookId: null }, { $set: { bookId: digitalBook._id } });
      if (linked.modifiedCount !== 1) throw new ApiError(409, "The digital file was assigned to another book.", "DIGITAL_ASSET_IN_USE");
    }
    for (const book of createdBooks) {
      await book.populate("categoryId", "name slug");
      await recordAudit({ actorId: req.user._id, action: "catalog.book.created", resourceType: "book", resourceId: book._id, metadata: { format: book.format } });
    }
    return successResponse(res, { books: createdBooks.map(publicBook) }, { status: 201, message: `${createdBooks.length} book edition${createdBooks.length === 1 ? "" : "s"} created.` });
  } catch (error) {
    if (createdBooks.length) {
      await Book.deleteMany({ _id: { $in: createdBooks.map((book) => book._id) } }).catch(() => {});
      if (req.body.digitalAssetId) await DigitalAsset.updateOne({ _id: req.body.digitalAssetId, bookId: { $in: createdBooks.map((book) => book._id) } }, { $set: { bookId: null } }).catch(() => {});
    }
    return next(error);
  }
});

router.post("/books", ...adminOnly, requireCsrf, validateBookBody(), async (req, res, next) => {
  try {
    const input = pickFields(req.body, bookFields);
    if (input.isbn === "") delete input.isbn;
    if (input.format === "digital") {
      if (input.stock > 0) throw new ApiError(400, "Digital books do not have physical stock.", "DIGITAL_STOCK_NOT_ALLOWED");
      input.stock = 0;
      input.priceMinor = 0;
      if (!input.digitalAssetId || !await DigitalAsset.exists({ _id: input.digitalAssetId, bookId: null })) throw new ApiError(400, "A digital book needs an unassigned PDF asset.", "DIGITAL_ASSET_REQUIRED");
    } else if (input.digitalAssetId) {
      throw new ApiError(400, "Physical books cannot use a digital download asset.", "DIGITAL_ASSET_FORMAT_MISMATCH");
    }
    await validateCategoryReference(input.categoryId);
    const book = await Book.create(input);
    if (input.digitalAssetId) {
      const linked = await DigitalAsset.updateOne({ _id: input.digitalAssetId, bookId: null }, { $set: { bookId: book._id } });
      if (linked.modifiedCount !== 1) { await book.deleteOne(); throw new ApiError(409, "The digital file was assigned to another book.", "DIGITAL_ASSET_IN_USE"); }
    }
    await book.populate("categoryId", "name slug");
    await recordAudit({ actorId: req.user._id, action: "catalog.book.created", resourceType: "book", resourceId: book._id });
    return successResponse(res, { book: publicBook(book) }, { status: 201, message: "Book created." });
  } catch (error) { return next(error); }
});

router.patch("/books/:id/stock", ...adminOnly, requireCsrf, validateRequest([
  param("id").isMongoId(), body("stock").isInt({ min: 0 }),
]), async (req, res, next) => {
  try {
    const book = await Book.findById(req.params.id).populate("categoryId", "name slug");
    if (!book) throw new ApiError(404, "Book not found.", "BOOK_NOT_FOUND");
    if (book.format === "digital" && Number(req.body.stock) !== 0) throw new ApiError(400, "Digital books do not have physical stock.", "DIGITAL_STOCK_NOT_ALLOWED");
    if (Number(req.body.stock) < book.reservedStock) throw new ApiError(409, "Stock cannot be lower than stock already reserved.", "STOCK_BELOW_RESERVED");
    book.stock = Number(req.body.stock);
    await book.save();
    await recordAudit({ actorId: req.user._id, action: "catalog.book.stock.updated", resourceType: "book", resourceId: book._id, metadata: { stock: book.stock } });
    return successResponse(res, { book: publicBook(book) }, { message: "Book stock updated." });
  } catch (error) { return next(error); }
});

router.patch("/books/:id", ...adminOnly, requireCsrf, validateRequest([param("id").isMongoId()]), validateBookBody({ partial: true }), async (req, res, next) => {
  try {
    const book = await Book.findById(req.params.id).select("+digitalAssetId");
    if (!book) throw new ApiError(404, "Book not found.", "BOOK_NOT_FOUND");
    const updates = pickFields(req.body, bookFields);
    if (updates.isbn === "") updates.isbn = undefined;
    if (updates.categoryId) await validateCategoryReference(updates.categoryId);
    if (updates.isActive === true && !updates.categoryId) await validateCategoryReference(book.categoryId);
    if (updates.format && updates.format !== book.format) {
      throw new ApiError(400, "Book format is fixed when the book record is created. Create a separate edition instead.", "BOOK_FORMAT_IMMUTABLE");
    }
    const nextFormat = updates.format || book.format;
    if (nextFormat === "digital") updates.priceMinor = 0;
    const nextDigitalAssetId = updates.digitalAssetId || book.digitalAssetId;
    if (nextFormat === "digital") {
      if (!nextDigitalAssetId) throw new ApiError(400, "A digital book needs a PDF asset.", "DIGITAL_ASSET_REQUIRED");
      if (updates.digitalAssetId && !await DigitalAsset.exists({ _id: updates.digitalAssetId, bookId: { $in: [null, book._id] } })) throw new ApiError(400, "Choose an unassigned digital asset.", "DIGITAL_ASSET_INVALID");
    } else if (updates.digitalAssetId || book.digitalAssetId) {
      throw new ApiError(400, "Physical books cannot use a digital download asset.", "DIGITAL_ASSET_FORMAT_MISMATCH");
    }
    const nextStock = updates.stock ?? book.stock;
    if (nextFormat === "digital" && nextStock !== 0) throw new ApiError(400, "Digital books do not have physical stock.", "DIGITAL_STOCK_NOT_ALLOWED");
    if (nextStock < book.reservedStock) throw new ApiError(409, "Stock cannot be lower than stock already reserved.", "STOCK_BELOW_RESERVED");
    const previousDigitalAssetId = book.digitalAssetId;
    let claimedDigitalAssetId = null;
    if (updates.digitalAssetId && String(updates.digitalAssetId) !== String(previousDigitalAssetId || "")) {
      const claim = await DigitalAsset.updateOne({ _id: updates.digitalAssetId, bookId: null }, { $set: { bookId: book._id } });
      if (claim.modifiedCount !== 1) throw new ApiError(409, "The digital file is already assigned to a book.", "DIGITAL_ASSET_IN_USE");
      claimedDigitalAssetId = updates.digitalAssetId;
    }
    Object.assign(book, updates);
    try { await book.save(); }
    catch (error) {
      if (claimedDigitalAssetId) await DigitalAsset.updateOne({ _id: claimedDigitalAssetId, bookId: book._id }, { $set: { bookId: null } }).catch(() => {});
      throw error;
    }
    if (claimedDigitalAssetId && previousDigitalAssetId) await DigitalAsset.updateOne({ _id: previousDigitalAssetId, bookId: book._id }, { $set: { bookId: null } });
    await book.populate("categoryId", "name slug");
    await recordAudit({ actorId: req.user._id, action: "catalog.book.updated", resourceType: "book", resourceId: book._id, metadata: { changedFields: Object.keys(updates) } });
    return successResponse(res, { book: publicBook(book) }, { message: "Book updated." });
  } catch (error) { return next(error); }
});

router.delete("/books/:id", ...adminOnly, requireCsrf, validateRequest([param("id").isMongoId()]), async (req, res, next) => {
  try {
    const book = await Book.findById(req.params.id);
    if (!book) throw new ApiError(404, "Book not found.", "BOOK_NOT_FOUND");
    book.isActive = false;
    await book.save();
    await recordAudit({ actorId: req.user._id, action: "catalog.book.deactivated", resourceType: "book", resourceId: book._id });
    return successResponse(res, { id: book.id, isActive: false }, { message: "Book deactivated." });
  } catch (error) { return next(error); }
});

router.get("/categories", async (_req, res, next) => {
  try {
    const categories = await Category.find({ isActive: true }).sort({ name: 1 });
    return successResponse(res, { categories: categories.map(publicCategoryRecord) });
  } catch (error) { return next(error); }
});

router.get("/categories/:id", async (req, res, next) => {
  try {
    const queryFilter = mongoose.isValidObjectId(req.params.id) ? { _id: req.params.id } : { slug: req.params.id.toLowerCase() };
    const category = await Category.findOne({ ...queryFilter, isActive: true });
    if (!category) throw new ApiError(404, "Category not found.", "CATEGORY_NOT_FOUND");
    return successResponse(res, { category: publicCategoryRecord(category) });
  } catch (error) { return next(error); }
});

router.get("/admin/categories", ...adminOnly, async (_req, res, next) => {
  try {
    const categories = await Category.find().sort({ name: 1 });
    return successResponse(res, { categories: categories.map(publicCategoryRecord) });
  } catch (error) { return next(error); }
});

router.post("/categories", ...adminOnly, requireCsrf, validateCategoryBody(), async (req, res, next) => {
  try {
    const category = await Category.create(pickFields(req.body, categoryFields));
    await recordAudit({ actorId: req.user._id, action: "catalog.category.created", resourceType: "category", resourceId: category._id });
    return successResponse(res, { category: publicCategoryRecord(category) }, { status: 201, message: "Category created." });
  } catch (error) { return next(error); }
});

router.patch("/categories/:id", ...adminOnly, requireCsrf, validateRequest([param("id").isMongoId()]), validateCategoryBody({ partial: true }), async (req, res, next) => {
  try {
    const category = await Category.findById(req.params.id);
    if (!category) throw new ApiError(404, "Category not found.", "CATEGORY_NOT_FOUND");
    if (req.body.isActive === false && (await Book.exists({ categoryId: category._id, isActive: true }) || await Listing.exists({ categoryId: category._id, status: "active" }))) {
      throw new ApiError(409, "Move or deactivate active books and listings before deactivating this category.", "CATEGORY_IN_USE");
    }
    Object.assign(category, pickFields(req.body, categoryFields));
    await category.save();
    await recordAudit({ actorId: req.user._id, action: "catalog.category.updated", resourceType: "category", resourceId: category._id });
    return successResponse(res, { category: publicCategoryRecord(category) }, { message: "Category updated." });
  } catch (error) { return next(error); }
});

router.delete("/categories/:id", ...adminOnly, requireCsrf, validateRequest([param("id").isMongoId()]), async (req, res, next) => {
  try {
    const category = await Category.findById(req.params.id);
    if (!category) throw new ApiError(404, "Category not found.", "CATEGORY_NOT_FOUND");
    if (await Book.exists({ categoryId: category._id, isActive: true }) || await Listing.exists({ categoryId: category._id, status: "active" })) {
      throw new ApiError(409, "Move or deactivate active books and listings before deactivating this category.", "CATEGORY_IN_USE");
    }
    category.isActive = false;
    await category.save();
    await recordAudit({ actorId: req.user._id, action: "catalog.category.deactivated", resourceType: "category", resourceId: category._id });
    return successResponse(res, { id: category.id, isActive: false }, { message: "Category deactivated." });
  } catch (error) { return next(error); }
});

export default router;
