import mongoose from "mongoose";

const paymentEventSchema = new mongoose.Schema({
  eventId: { type: String, required: true, unique: true },
  orderId: { type: mongoose.Schema.Types.ObjectId, ref: "Order", default: null },
  eventType: { type: String, required: true, maxlength: 120 },
  status: { type: String, enum: ["received", "processed", "failed"], default: "received" },
  processedAt: { type: Date, default: null },
}, { timestamps: { createdAt: true, updatedAt: false } });

export const PaymentEvent = mongoose.models.PaymentEvent || mongoose.model("PaymentEvent", paymentEventSchema);
