import mongoose from "mongoose";

const orderAddressSchema = new mongoose.Schema({
  fullName: { type: String, required: true, trim: true, maxlength: 100 },
  phone: { type: String, required: true, trim: true, maxlength: 30 },
  country: { type: String, required: true, trim: true, maxlength: 80 },
  governorate: { type: String, required: true, trim: true, maxlength: 100 },
  city: { type: String, required: true, trim: true, maxlength: 100 },
  street: { type: String, required: true, trim: true, maxlength: 160 },
  buildingNumber: { type: String, required: true, trim: true, maxlength: 30 },
  apartmentNumber: { type: String, trim: true, maxlength: 30, default: "" },
  postalCode: { type: String, trim: true, maxlength: 20, default: "" },
  additionalDetails: { type: String, trim: true, maxlength: 300, default: "" },
}, { _id: false });

const orderItemSchema = new mongoose.Schema({
  cartItemId: { type: mongoose.Schema.Types.ObjectId, default: null },
  itemType: { type: String, enum: ["book", "listing"], required: true },
  bookId: { type: mongoose.Schema.Types.ObjectId, ref: "Book", default: null },
  listingId: { type: mongoose.Schema.Types.ObjectId, ref: "Listing", default: null },
  sellerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  title: { type: String, required: true, trim: true, maxlength: 200 },
  author: { type: String, required: true, trim: true, maxlength: 160 },
  image: { type: String, default: "" },
  format: { type: String, enum: ["physical", "digital"], default: "physical" },
  conditionGrade: { type: String, enum: ["like_new", "good", "fair", "unacceptable"], default: null },
  quantity: { type: Number, required: true, min: 1, max: 99, validate: Number.isInteger },
  unitPriceMinor: { type: Number, required: true, min: 0, validate: Number.isInteger },
  lineTotalMinor: { type: Number, required: true, min: 0, validate: Number.isInteger },
  fulfillmentStatus: { type: String, enum: ["pending", "processing", "shipped", "delivered", "completed", "cancelled"], default: "pending" },
}, { _id: true });

orderItemSchema.pre("validate", function orderItemReference() {
  const valid = (this.itemType === "book" && this.bookId && !this.listingId)
    || (this.itemType === "listing" && this.listingId && !this.bookId && this.quantity === 1);
  if (!valid) this.invalidate("itemType", "Order item must reference exactly one matching book or listing.");
});

const statusHistorySchema = new mongoose.Schema({
  status: { type: String, required: true },
  timestamp: { type: Date, default: Date.now },
  actorId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  note: { type: String, trim: true, maxlength: 500, default: "" },
}, { _id: false });

const orderSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  orderNumber: { type: String, required: true, unique: true },
  items: { type: [orderItemSchema], required: true, validate: [(items) => items.length > 0, "An order must contain at least one item."] },
  shippingAddress: { type: orderAddressSchema, default: null },
  subtotalMinor: { type: Number, required: true, min: 0, validate: Number.isInteger },
  shippingCostMinor: { type: Number, required: true, min: 0, validate: Number.isInteger },
  totalMinor: { type: Number, required: true, min: 0, validate: Number.isInteger },
  currency: { type: String, enum: ["EGP"], default: "EGP" },
  paymentMethod: { type: String, enum: ["cod", "stripe"], required: true },
  paymentStatus: { type: String, enum: ["UNPAID", "PENDING", "PAID", "FAILED", "REFUND_PENDING", "REFUNDED"], default: "UNPAID" },
  stripeCheckoutUrl: { type: String, default: "", select: false },
  paymentIntentId: { type: String, default: "" },
  stripeSessionId: { type: String, default: "", select: false },
  reservationExpiresAt: { type: Date, default: null },
  status: { type: String, enum: ["PENDING_PAYMENT", "CONFIRMED", "PROCESSING", "SHIPPED", "DELIVERED", "COMPLETED", "CANCELLED", "EXPIRED"], required: true },
  idempotencyKey: { type: String, required: true, trim: true, maxlength: 100 },
  statusHistory: { type: [statusHistorySchema], default: [] },
  cancellationReason: { type: String, trim: true, maxlength: 500, default: "" },
}, { timestamps: true, optimisticConcurrency: true });

orderSchema.index({ userId: 1, createdAt: -1 });
orderSchema.index({ "items.sellerId": 1, createdAt: -1 });
orderSchema.index({ userId: 1, idempotencyKey: 1 }, { unique: true });

export const Order = mongoose.models.Order || mongoose.model("Order", orderSchema);
