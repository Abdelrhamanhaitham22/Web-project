import mongoose from "mongoose";

const imageSchema = new mongoose.Schema({
  secureUrl: { type: String, required: true, trim: true },
  publicId: { type: String, trim: true, default: "" },
  alt: { type: String, trim: true, maxlength: 160, default: "" },
}, { _id: false });

const bookSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, minlength: 1, maxlength: 200 },
  author: { type: String, required: true, trim: true, minlength: 1, maxlength: 160 },
  description: { type: String, required: true, trim: true, maxlength: 5000 },
  language: { type: String, required: true, trim: true, maxlength: 80 },
  categoryId: { type: mongoose.Schema.Types.ObjectId, ref: "Category", required: true },
  format: { type: String, enum: ["physical", "digital"], required: true },
  priceMinor: { type: Number, required: true, min: 0, validate: Number.isInteger },
  stock: { type: Number, min: 0, default: 0, validate: Number.isInteger },
  reservedStock: { type: Number, min: 0, default: 0, validate: Number.isInteger },
  isbn: { type: String, trim: true, uppercase: true, maxlength: 20 },
  publisher: { type: String, trim: true, maxlength: 160, default: "" },
  publicationDate: { type: Date, default: null },
  digitalAssetId: { type: mongoose.Schema.Types.ObjectId, ref: "DigitalAsset", default: null, select: false },
  images: { type: [imageSchema], default: [] },
  averageRating: { type: Number, min: 0, max: 5, default: 0 },
  reviewCount: { type: Number, min: 0, default: 0 },
  featured: { type: Boolean, default: false },
  isActive: { type: Boolean, default: true },
}, { timestamps: true, optimisticConcurrency: true });

bookSchema.index({ title: "text", author: "text" });
bookSchema.index({ isActive: 1, categoryId: 1, priceMinor: 1 });
bookSchema.index({ isActive: 1, createdAt: -1 });
bookSchema.index({ isActive: 1, averageRating: -1 });
bookSchema.index({ isbn: 1 }, { name: "isbn_lookup", sparse: true });

function relatedValue(documentOrQuery, field) {
  if (documentOrQuery instanceof mongoose.Query) {
    const update = documentOrQuery.getUpdate() || {};
    return update.$set?.[field] ?? update.$setOnInsert?.[field] ?? documentOrQuery.get(field);
  }
  return documentOrQuery[field];
}

bookSchema.path("reservedStock").validate(function reservedDoesNotExceedTotal(value) {
  const stock = relatedValue(this, "stock"); const format = relatedValue(this, "format");
  if (stock === undefined) return true;
  return value <= stock && (format !== "digital" || value === 0);
}, "Reserved stock cannot exceed physical stock.");
bookSchema.path("stock").validate(function validPhysicalStock(value) {
  const format = relatedValue(this, "format");
  return format !== "digital" || value === 0;
}, "Digital books cannot have physical stock.");

export const Book = mongoose.models.Book || mongoose.model("Book", bookSchema);
