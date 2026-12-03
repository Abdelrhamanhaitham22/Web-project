import "dotenv/config";

function parsePort(value) {
  const port = Number.parseInt(value ?? "5000", 10);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT must be an integer between 1 and 65535.");
  }
  return port;
}

function parseTrustProxyHops(value) {
  const hops = Number(value ?? 0);
  if (!Number.isInteger(hops) || hops < 0) {
    throw new Error("TRUST_PROXY must be a non-negative integer.");
  }
  return hops;
}

function parseNonNegativeInteger(value, name, fallback = 0) {
  const amount = Number(value ?? fallback);
  if (!Number.isInteger(amount) || amount < 0) throw new Error(`${name} must be a non-negative integer.`);
  return amount;
}

const port = parsePort(process.env.PORT);
const mongodbUri = process.env.MONGODB_URI?.trim();
const jwtSecret = process.env.JWT_SECRET?.trim();
const stripeSecretKey = process.env.STRIPE_SECRET_KEY?.trim() || "";
const stripeWebhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim() || "";

if (!mongodbUri) {
  throw new Error("MONGODB_URI is required. Copy backend/.env.example to backend/.env and configure it.");
}

if (!jwtSecret || jwtSecret.length < 32 || jwtSecret.startsWith("replace-with")) {
  throw new Error("JWT_SECRET must be a random secret with at least 32 characters.");
}

export const env = Object.freeze({
  nodeEnv: process.env.NODE_ENV ?? "development",
  port,
  mongodbUri,
  jwtSecret,
  sessionDurationMs: 7 * 24 * 60 * 60 * 1000,
  isProduction: process.env.NODE_ENV === "production",
  adminBootstrapEmail: process.env.ADMIN_BOOTSTRAP_EMAIL?.trim().toLowerCase(),
  adminBootstrapPassword: process.env.ADMIN_BOOTSTRAP_PASSWORD,
  frontendOrigin: process.env.FRONTEND_ORIGIN ?? "http://localhost:" + port,
  serveFrontend: process.env.SERVE_FRONTEND !== "false",
  trustProxyHops: parseTrustProxyHops(process.env.TRUST_PROXY),
  shippingCostMinor: parseNonNegativeInteger(process.env.SHIPPING_COST_MINOR, "SHIPPING_COST_MINOR"),
  stripeSecretKey,
  stripeWebhookSecret,
});
