import { Router } from "express";
import { body, param } from "express-validator";
import { Book } from "../models/Book.js";
import { Listing } from "../models/Listing.js";
import { Wishlist } from "../models/Wishlist.js";
import { requireAuth, requireCsrf, requireRole } from "../middleware/auth.middleware.js";
import { validateRequest } from "../middleware/validation.middleware.js";
import { ApiError } from "../utils/ApiError.js";
import { successResponse } from "../utils/ApiResponse.js";

const router = Router();
const memberOnly = [requireAuth, requireRole("buyer", "seller")];

async function getOrCreateWishlist(userId) {
  try {
    return await Wishlist.findOneAndUpdate({ userId }, { $setOnInsert: { userId, items: [] } }, { upsert: true, returnDocument: "after", setDefaultsOnInsert: true });
  } catch (error) {
    if (error.code === 11000) return Wishlist.findOne({ userId });
    throw error;
  }
}

async function publicWishlistItem(item) {
  if (item.itemType === "book") {
    const book = await Book.findOne({ _id: item.bookId, isActive: true }).populate("categoryId", "name slug");
    return book ? {
      id: item.id, itemType: "book", itemId: book.id, title: book.title, author: book.author,
      priceMinor: book.priceMinor, currency: "EGP", image: book.images[0] || null,
      available: book.format === "digital" || book.stock > book.reservedStock,
      itemUrl: `/pages/book-details.html?id=${encodeURIComponent(book.id)}`,
    } : { id: item.id, itemType: "book", itemId: String(item.bookId), title: "Unavailable book", available: false };
  }
  const listing = await Listing.findOne({ _id: item.listingId, status: "active" }).populate("sellerId", "fullName");
  return listing ? {
    id: item.id, itemType: "listing", itemId: listing.id, title: listing.title, author: listing.author,
    conditionGrade: listing.conditionGrade, priceMinor: listing.priceMinor, currency: "EGP",
    image: listing.images[0] || null, available: true,
    itemUrl: `/pages/listing-details.html?id=${encodeURIComponent(listing.id)}`,
  } : { id: item.id, itemType: "listing", itemId: String(item.listingId), title: "Unavailable listing", available: false };
}

router.get("/wishlist", ...memberOnly, async (req, res, next) => {
  try {
    const wishlist = await getOrCreateWishlist(req.user._id);
    return successResponse(res, { items: await Promise.all(wishlist.items.map(publicWishlistItem)) });
  } catch (error) { return next(error); }
});

router.post("/wishlist/items", ...memberOnly, requireCsrf, validateRequest([
  body("itemType").isIn(["book", "listing"]),
  body("bookId").if((_value, { req }) => req.body.itemType === "book").isMongoId(),
  body("listingId").if((_value, { req }) => req.body.itemType === "listing").isMongoId(),
]), async (req, res, next) => {
  try {
    const itemType = req.body.itemType; const itemId = itemType === "book" ? req.body.bookId : req.body.listingId;
    const exists = itemType === "book" ? await Book.exists({ _id: itemId, isActive: true }) : await Listing.exists({ _id: itemId, status: "active" });
    if (!exists) throw new ApiError(404, "This item is unavailable.", "WISHLIST_ITEM_UNAVAILABLE");
    const wishlist = await getOrCreateWishlist(req.user._id);
    const duplicate = wishlist.items.some((item) => item.itemType === itemType && String(itemType === "book" ? item.bookId : item.listingId) === String(itemId));
    if (!duplicate) wishlist.items.push({ itemType, ...(itemType === "book" ? { bookId: itemId } : { listingId: itemId }) });
    await wishlist.save();
    return successResponse(res, { items: await Promise.all(wishlist.items.map(publicWishlistItem)) }, { status: duplicate ? 200 : 201, message: duplicate ? "Already in your wishlist." : "Added to your wishlist." });
  } catch (error) { return next(error); }
});

router.delete("/wishlist/items/:id", ...memberOnly, requireCsrf, validateRequest([param("id").isMongoId()]), async (req, res, next) => {
  try {
    const wishlist = await Wishlist.findOne({ userId: req.user._id });
    if (!wishlist?.items.id(req.params.id)) throw new ApiError(404, "Wishlist item not found.", "WISHLIST_ITEM_NOT_FOUND");
    wishlist.items.id(req.params.id).deleteOne(); await wishlist.save();
    return successResponse(res, { items: await Promise.all(wishlist.items.map(publicWishlistItem)) }, { message: "Removed from your wishlist." });
  } catch (error) { return next(error); }
});

router.delete("/wishlist", ...memberOnly, requireCsrf, async (req, res, next) => {
  try {
    const wishlist = await getOrCreateWishlist(req.user._id); wishlist.items = []; await wishlist.save();
    return successResponse(res, { items: [] }, { message: "Wishlist cleared." });
  } catch (error) { return next(error); }
});

export default router;
