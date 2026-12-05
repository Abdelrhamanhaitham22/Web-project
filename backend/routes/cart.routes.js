import { Router } from "express";
import { body, param } from "express-validator";
import { Cart } from "../models/Cart.js";
import { Book } from "../models/Book.js";
import { Listing } from "../models/Listing.js";
import { requireAuth, requireCsrf, requireRole } from "../middleware/auth.middleware.js";
import { validateRequest } from "../middleware/validation.middleware.js";
import { ApiError } from "../utils/ApiError.js";
import { successResponse } from "../utils/ApiResponse.js";

const router = Router();
const buyerOnly = [requireAuth, requireRole("buyer", "seller")];

async function getOrCreateCart(userId) {
  try {
    return await Cart.findOneAndUpdate({ userId }, { $setOnInsert: { userId, items: [] } }, { upsert: true, returnDocument: "after", setDefaultsOnInsert: true });
  } catch (error) {
    if (error.code === 11000) return Cart.findOne({ userId });
    throw error;
  }
}

async function resolveItem(item, userId) {
  if (item.itemType === "book") {
    const book = await Book.findOne({ _id: item.bookId, isActive: true }).populate("categoryId", "name slug");
    if (!book) return { available: false, itemType: "book", itemId: String(item.bookId), title: "Unavailable book", quantity: item.quantity, unitPriceMinor: null, lineTotalMinor: null, availableStock: 0 };
    const availableStock = book.format === "digital" ? null : Math.max(0, book.stock - book.reservedStock);
    return {
      itemType: "book", itemId: book.id, title: book.title, author: book.author,
      image: book.images[0]?.secureUrl || "", imageAlt: book.images[0]?.alt || book.title,
      quantity: item.quantity, unitPriceMinor: book.priceMinor, lineTotalMinor: book.priceMinor * item.quantity,
      format: book.format, available: book.format === "digital" || availableStock >= item.quantity,
      availableStock, itemUrl: `/pages/book-details.html?id=${encodeURIComponent(book.id)}`,
    };
  }
  const listing = await Listing.findOne({ _id: item.listingId, status: "active" }).populate("sellerId", "fullName");
  if (!listing) return { available: false, itemType: "listing", itemId: String(item.listingId), title: "Unavailable secondhand book", quantity: 1, unitPriceMinor: null, lineTotalMinor: null, availableStock: 0 };
  const sellerOwns = String(listing.sellerId._id) === String(userId);
  return {
    itemType: "listing", itemId: listing.id, title: listing.title, author: listing.author,
    image: listing.images[0]?.secureUrl || "", imageAlt: listing.images[0]?.alt || listing.title,
    quantity: 1, unitPriceMinor: listing.priceMinor, lineTotalMinor: listing.priceMinor,
    format: "physical", conditionGrade: listing.conditionGrade,
    seller: { id: String(listing.sellerId._id), displayName: listing.sellerId.fullName },
    available: !sellerOwns, availableStock: sellerOwns ? 0 : 1,
    itemUrl: `/pages/listing-details.html?id=${encodeURIComponent(listing.id)}`,
    warning: sellerOwns ? "You cannot purchase your own listing." : "",
  };
}

async function cartView(cart, userId) {
  const items = await Promise.all(cart.items.map(async (item) => ({ ...await resolveItem(item, userId), id: item.id })));
  const availableItems = items.filter((item) => item.available && Number.isInteger(item.lineTotalMinor));
  const subtotalMinor = availableItems.reduce((total, item) => total + item.lineTotalMinor, 0);
  return {
    items,
    subtotalMinor,
    currency: "EGP",
    itemCount: items.reduce((count, item) => count + item.quantity, 0),
    warnings: items.filter((item) => !item.available).map(({ itemId, warning, title }) => ({ itemId, title, message: warning || "This item is no longer available." })),
  };
}

async function loadCurrentItem(itemType, id, quantity, userId) {
  if (itemType === "book") {
    const book = await Book.findOne({ _id: id, isActive: true });
    if (!book) throw new ApiError(404, "Book is unavailable.", "CART_ITEM_UNAVAILABLE");
    if (book.format === "physical" && book.stock - book.reservedStock < quantity) throw new ApiError(409, "There is not enough stock for that quantity.", "INSUFFICIENT_STOCK");
    if (book.format === "digital" && quantity !== 1) throw new ApiError(400, "Digital book quantity must be one.", "QUANTITY_INVALID");
    return book;
  }
  const listing = await Listing.findOne({ _id: id, status: "active" });
  if (!listing) throw new ApiError(404, "Secondhand listing is unavailable.", "CART_ITEM_UNAVAILABLE");
  if (quantity !== 1) throw new ApiError(400, "A secondhand book has a quantity of one.", "QUANTITY_INVALID");
  if (String(listing.sellerId) === String(userId)) throw new ApiError(400, "You cannot purchase your own listing.", "OWN_LISTING_PURCHASE_FORBIDDEN");
  return listing;
}

router.get("/cart", ...buyerOnly, async (req, res, next) => {
  try {
    const cart = await getOrCreateCart(req.user._id);
    return successResponse(res, await cartView(cart, req.user._id));
  } catch (error) { return next(error); }
});

router.post("/cart/items", ...buyerOnly, requireCsrf, validateRequest([
  body("itemType").isIn(["book", "listing"]),
  body("bookId").if((_value, { req }) => req.body.itemType === "book").isMongoId(),
  body("listingId").if((_value, { req }) => req.body.itemType === "listing").isMongoId(),
  body("quantity").optional().isInt({ min: 1, max: 99 }),
]), async (req, res, next) => {
  try {
    const quantity = Number(req.body.quantity || 1);
    const id = req.body.itemType === "book" ? req.body.bookId : req.body.listingId;
    const currentItem = await loadCurrentItem(req.body.itemType, id, quantity, req.user._id);
    const cart = await getOrCreateCart(req.user._id);
    const existing = cart.items.find((item) => String(req.body.itemType === "book" ? item.bookId : item.listingId) === String(id));
    if (existing) {
      if (req.body.itemType === "listing" || currentItem.format === "digital") existing.quantity = 1;
      else existing.quantity += quantity;
      await loadCurrentItem(req.body.itemType, id, existing.quantity, req.user._id);
    } else {
      cart.items.push({ itemType: req.body.itemType, ...(req.body.itemType === "book" ? { bookId: id } : { listingId: id }), quantity: req.body.itemType === "listing" ? 1 : quantity });
    }
    await cart.save();
    return successResponse(res, await cartView(cart, req.user._id), { status: 201, message: "Added to your cart." });
  } catch (error) { return next(error); }
});

router.patch("/cart/items/:id", ...buyerOnly, requireCsrf, validateRequest([
  param("id").isMongoId(), body("quantity").isInt({ min: 1, max: 99 }),
]), async (req, res, next) => {
  try {
    const cart = await Cart.findOne({ userId: req.user._id });
    const item = cart?.items.id(req.params.id);
    if (!item) throw new ApiError(404, "Cart item not found.", "CART_ITEM_NOT_FOUND");
    if (item.itemType === "listing" && Number(req.body.quantity) !== 1) throw new ApiError(400, "A secondhand book has a quantity of one.", "QUANTITY_INVALID");
    const id = item.itemType === "book" ? item.bookId : item.listingId;
    await loadCurrentItem(item.itemType, id, Number(req.body.quantity), req.user._id);
    item.quantity = Number(req.body.quantity);
    await cart.save();
    return successResponse(res, await cartView(cart, req.user._id), { message: "Cart quantity updated." });
  } catch (error) { return next(error); }
});

router.delete("/cart/items/:id", ...buyerOnly, requireCsrf, validateRequest([param("id").isMongoId()]), async (req, res, next) => {
  try {
    const cart = await Cart.findOne({ userId: req.user._id });
    if (!cart?.items.id(req.params.id)) throw new ApiError(404, "Cart item not found.", "CART_ITEM_NOT_FOUND");
    cart.items.id(req.params.id).deleteOne();
    await cart.save();
    return successResponse(res, await cartView(cart, req.user._id), { message: "Removed from your cart." });
  } catch (error) { return next(error); }
});

router.delete("/cart", ...buyerOnly, requireCsrf, async (req, res, next) => {
  try {
    const cart = await getOrCreateCart(req.user._id);
    cart.items = [];
    await cart.save();
    return successResponse(res, await cartView(cart, req.user._id), { message: "Cart cleared." });
  } catch (error) { return next(error); }
});

export { cartView, getOrCreateCart };
export default router;
