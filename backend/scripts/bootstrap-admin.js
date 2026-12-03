import { connectDatabase, disconnectDatabase } from "../config/database.js";
import { env } from "../config/env.js";
import { User } from "../models/User.js";
import { hashPassword } from "../utils/auth.js";

async function bootstrapAdmin() {
  if (env.isProduction) throw new Error("Admin bootstrap is disabled in production.");
  const email = env.adminBootstrapEmail;
  const password = env.adminBootstrapPassword;
  if (!email || !password || password.length < 12 || password.length > 128) {
    throw new Error("Set ADMIN_BOOTSTRAP_EMAIL and ADMIN_BOOTSTRAP_PASSWORD (12–128 characters) in backend/.env.");
  }
  await connectDatabase();
  const existing = await User.findOne({ email });
  if (existing) throw new Error("An account with the bootstrap email already exists; no changes were made.");
  await User.create({ fullName: "Store Administrator", email, passwordHash: await hashPassword(password), role: "admin" });
  console.info("Administrator account created. Remove the bootstrap credentials from backend/.env now.");
}

bootstrapAdmin()
  .catch((error) => {
    console.error("Admin bootstrap failed: " + error.message);
    process.exitCode = 1;
  })
  .finally(disconnectDatabase);
