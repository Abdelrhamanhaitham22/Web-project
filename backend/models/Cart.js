import mongoose from "mongoose";

const cartItemSchema = new mongoose.Schema({
  itemType: { type: String, enum: ["book", "listing"], required: true },
  bookId: { type: mongoose.Schema.Types.ObjectId, ref: "Book", default: null },
  listingId: { type: mongoose.Schema.Types.ObjectId, ref: "Listing", default: null },
  quantity: { type: Number, required: true, min: 1, max: 99, validate: Number.isInteger },
  addedAt: { type: Date, default: Date.now },
}, { timestamps: false });

cartItemSchema.pre("validate", function cartItemReference() {
  const valid = (this.itemType === "book" && this.bookId && !this.listingId)
    || (this.itemType === "listing" && this.listingId && !this.bookId);
  if (!valid) this.invalidate("itemType", "Cart item must reference exactly one matching book or listing.");
  if (this.itemType === "listing" && this.quantity !== 1) this.invalidate("quantity", "A secondhand listing has a quantity of one.");
});

const cartSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, unique: true },
  items: { type: [cartItemSchema], default: [] },
}, { timestamps: true, optimisticConcurrency: true });

export const Cart = mongoose.models.Cart || mongoose.model("Cart", cartSchema);
