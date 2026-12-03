import mongoose from "mongoose";

const addressSchema = new mongoose.Schema({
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
  isDefault: { type: Boolean, default: false },
}, { timestamps: true });

const userSchema = new mongoose.Schema({
  fullName: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
  email: { type: String, required: true, trim: true, lowercase: true, maxlength: 254 },
  passwordHash: { type: String, required: true, select: false },
  phone: { type: String, trim: true, maxlength: 30, default: "" },
  avatar: { type: String, default: "" },
  role: { type: String, enum: ["buyer", "seller", "admin"], default: "buyer" },
  status: { type: String, enum: ["active", "suspended"], default: "active" },
  tokenVersion: { type: Number, default: 0, select: false },
  addresses: { type: [addressSchema], default: [] },
}, { timestamps: true });

userSchema.index({ email: 1 }, { unique: true });

export const User = mongoose.models.User || mongoose.model("User", userSchema);
