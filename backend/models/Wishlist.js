import mongoose from "mongoose";

const wishlistItemSchema = new mongoose.Schema({
  itemType: { type: String, enum: ["book", "listing"], required: true },
  bookId: { type: mongoose.Schema.Types.ObjectId, ref: "Book", default: null },
  listingId: { type: mongoose.Schema.Types.ObjectId, ref: "Listing", default: null },
  addedAt: { type: Date, default: Date.now },
}, { timestamps: false });

wishlistItemSchema.pre("validate", function wishlistItemReference() {
  const valid = (this.itemType === "book" && this.bookId && !this.listingId)
    || (this.itemType === "listing" && this.listingId && !this.bookId);
  if (!valid) this.invalidate("itemType", "Wishlist item must reference exactly one matching book or listing.");
});

const wishlistSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, unique: true },
  items: { type: [wishlistItemSchema], default: [] },
}, { timestamps: true, optimisticConcurrency: true });

export const Wishlist = mongoose.models.Wishlist || mongoose.model("Wishlist", wishlistSchema);
