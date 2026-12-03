import cors from "cors";
import cookieParser from "cookie-parser";
import express from "express";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";
import morgan from "morgan";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { env } from "./config/env.js";
import { apiNotFound, pageNotFound } from "./middleware/notFound.middleware.js";
import { errorHandler } from "./middleware/error.middleware.js";
import healthRouter from "./routes/health.routes.js";
import authRouter from "./routes/auth.routes.js";
import usersRouter from "./routes/users.routes.js";
import adminUsersRouter from "./routes/admin-users.routes.js";
import { requireSameOrigin } from "./middleware/auth.middleware.js";
import catalogRouter from "./routes/catalog.routes.js";
import listingsRouter from "./routes/listings.routes.js";
import uploadsRouter from "./routes/uploads.routes.js";
import cartRouter from "./routes/cart.routes.js";
import ordersRouter from "./routes/orders.routes.js";
import adminOperationsRouter from "./routes/admin-operations.routes.js";
import wishlistRouter from "./routes/wishlist.routes.js";
import reviewsRouter from "./routes/reviews.routes.js";
import libraryRouter from "./routes/library.routes.js";
import paymentsRouter from "./routes/payments.routes.js";

const app = express();
const currentDirectory = dirname(fileURLToPath(import.meta.url));
const frontendDirectory = resolve(currentDirectory, "../frontend");

app.disable("x-powered-by");
app.locals.notFoundPage = env.serveFrontend
  ? resolve(frontendDirectory, "pages/404.html")
  : null;

if (env.trustProxyHops > 0) {
  app.set("trust proxy", env.trustProxyHops);
}

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      imgSrc: ["'self'", "data:", "https://res.cloudinary.com"],
    },
  },
}));
app.use(cors({
  origin: env.frontendOrigin,
  credentials: true,
}));
app.use(morgan("tiny"));
app.use("/api/v1/payments/stripe/webhook", express.raw({ type: "application/json", limit: "1mb" }));
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: false, limit: "1mb" }));
app.use(cookieParser());
app.use("/api/v1", requireSameOrigin);

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 200,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many requests. Please try again later.",
    code: "RATE_LIMITED",
  },
});
app.use("/api/v1", apiLimiter, healthRouter, authRouter, usersRouter, adminUsersRouter, catalogRouter, listingsRouter, uploadsRouter, cartRouter, ordersRouter, adminOperationsRouter, wishlistRouter, reviewsRouter, libraryRouter, paymentsRouter);
app.use("/api/v1", apiNotFound);

if (env.serveFrontend) {
  app.use(express.static(frontendDirectory, {
    extensions: ["html"],
    fallthrough: true,
  }));
}

app.use(pageNotFound);
app.use(errorHandler);

export default app;
