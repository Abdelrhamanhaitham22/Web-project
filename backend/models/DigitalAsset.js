import mongoose from "mongoose";

const digitalAssetSchema = new mongoose.Schema({
  uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  originalName: { type: String, required: true, trim: true, maxlength: 200 },
  storagePath: { type: String, required: true, select: false },
  sizeBytes: { type: Number, required: true, min: 1, max: 50 * 1024 * 1024 },
  bookId: { type: mongoose.Schema.Types.ObjectId, ref: "Book", default: null, index: true },
}, { timestamps: true });

export const DigitalAsset = mongoose.models.DigitalAsset || mongoose.model("DigitalAsset", digitalAssetSchema);
