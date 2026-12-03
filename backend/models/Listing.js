import mongoose from "mongoose";

const imageSchema = new mongoose.Schema({
  assetId: { type: mongoose.Schema.Types.ObjectId, ref: "ImageAsset", required: true },
  secureUrl: { type: String, required: true, trim: true },
  publicId: { type: String, required: true, trim: true },
  alt: { type: String, trim: true, maxlength: 160, default: "" },
}, { _id: false });

const conditionDetailsSchema = new mongoose.Schema({
  cover: { type: Number, required: true, min: 0, max: 100 },
  pages: { type: Number, required: true, min: 0, max: 100 },
  binding: { type: Number, required: true, min: 0, max: 100 },
  markings: { type: Number, required: true, min: 0, max: 100 },
  missingPages: { type: Boolean, default: false },
  severeDamage: { type: Boolean, default: false },
}, { _id: false });

const listingSchema = new mongoose.Schema({
  sellerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  bookId: { type: mongoose.Schema.Types.ObjectId, ref: "Book", default: null },
  categoryId: { type: mongoose.Schema.Types.ObjectId, ref: "Category", required: true },
  title: { type: String, required: true, trim: true, minlength: 1, maxlength: 200 },
  author: { type: String, required: true, trim: true, minlength: 1, maxlength: 160 },
  description: { type: String, required: true, trim: true, minlength: 1, maxlength: 3000 },
  isbn: { type: String, trim: true, uppercase: true, maxlength: 20, default: "" },
  priceMinor: { type: Number, required: true, min: 1, validate: Number.isInteger },
  currency: { type: String, enum: ["EGP"], default: "EGP" },
  conditionDetails: { type: conditionDetailsSchema, required: true },
  conditionScore: { type: Number, required: true, min: 0, max: 100 },
  conditionGrade: { type: String, enum: ["like_new", "good", "fair", "unacceptable"], required: true },
  damageDescription: { type: String, trim: true, maxlength: 1000, default: "" },
  images: { type: [imageSchema], validate: [(images) => images.length >= 2 && images.length <= 6, "A listing needs 2–6 photos."] },
  status: { type: String, enum: ["pending", "active", "rejected", "reserved", "sold", "inactive"], default: "pending", index: true },
  rejectionReason: { type: String, trim: true, maxlength: 1000, default: "" },
  reservationOrderId: { type: mongoose.Schema.Types.ObjectId, ref: "Order", default: null },
  reservedUntil: { type: Date, default: null },
  soldAt: { type: Date, default: null },
}, { timestamps: true, optimisticConcurrency: true });

listingSchema.index({ status: 1, categoryId: 1, priceMinor: 1 });
listingSchema.index({ status: 1, conditionGrade: 1, createdAt: -1 });
listingSchema.index({ sellerId: 1, status: 1, createdAt: -1 });
listingSchema.index({ title: "text", author: "text" });

export const Listing = mongoose.models.Listing || mongoose.model("Listing", listingSchema);
