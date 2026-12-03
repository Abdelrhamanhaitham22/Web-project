import mongoose from "mongoose";

const imageAssetSchema = new mongoose.Schema({
  uploaderId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  publicId: { type: String, required: true, unique: true },
  secureUrl: { type: String, required: true },
  storagePath: { type: String, required: true },
  contentType: { type: String, enum: ["image/jpeg", "image/png", "image/webp"], required: true },
  sizeBytes: { type: Number, required: true, min: 1, max: 5 * 1024 * 1024 },
  alt: { type: String, trim: true, maxlength: 160, default: "" },
  listingId: { type: mongoose.Schema.Types.ObjectId, ref: "Listing", default: null, index: true },
}, { timestamps: true });

export const ImageAsset = mongoose.models.ImageAsset || mongoose.model("ImageAsset", imageAssetSchema);
