import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";

import authRoutes from "./routes/auth.routes.js";
import cartRoutes from "./routes/cart.routes.js";
import messageRoutes from "./routes/message.routes.js";
import analyticsRoutes from "./routes/analytics.routes.js";
import adminRoutes from "./routes/admin.routes.js";
import behaviorRoutes from "./routes/behavior.routes.js";
import productRoutes from "./routes/product.routes.js";
import stallRoutes from "./routes/stall.routes.js";
import orderRoutes from "./routes/order.routes.js";
import eventRoutes from "./routes/event.routes.js";
import posRoutes from "./routes/pos.routes.js";
import notificationRoutes from "./routes/notification.routes.js";
import statsRoutes from "./routes/stats.routes.js";
import { productPhotoDirectory } from "./middleware/productPhoto.js";
import { planStore, ready } from "./data/marketStore.js";
import planRoutes from "./routes/plan.routes.js";
import reviewRoutes from "./routes/review.routes.js";
import favoriteRoutes from "./routes/favorite.routes.js";
import { databaseLabel } from "./db/index.js";
import { usingSupabaseStorage } from "./services/photoStorage.js";
import { checkEmailConfig } from "./services/email.js";

const app = express();
const PORT = process.env.PORT || 5001;

// ── Security middleware ──────────────────────────────────────────────────────
// Tokens and stored codes are signed with JWT_SECRET; refuse to run production on a guessable one.
if (process.env.NODE_ENV === "production" && (process.env.JWT_SECRET || "").length < 32) {
  console.error("[config] Set JWT_SECRET to a private random string of 32+ characters before running in production.");
  process.exit(1);
}
app.use(helmet());
// FRONTEND_URL may list several sites, comma-separated (e.g. the vercel.app address and a custom domain).
const allowedOrigins = (process.env.FRONTEND_URL || "http://localhost:5173").split(",").map((origin) => origin.trim().replace(/\/+$/, "")).filter(Boolean);
app.use(
  cors({
    origin: allowedOrigins.length === 1 ? allowedOrigins[0] : allowedOrigins,
    credentials: true,
  }),
);
app.use(express.json({ limit: "100kb" }));
app.use(express.urlencoded({ extended: true, limit: "100kb" }));

// ── Rate limiting ────────────────────────────────────────────────────────────
// Which proxies may tell us the client's real IP (X-Forwarded-For). The default,
// "loopback", covers the Vite dev server and a reverse proxy on the same machine.
// Hosts like Render put one proxy in front of the app: set TRUST_PROXY=1 there,
// or every user shares one IP and one rate limit.
// On Vercel, one proxy (Vercel's edge) sits in front of the app.
const trustProxy = process.env.TRUST_PROXY?.trim() || (process.env.VERCEL ? "1" : "loopback");
app.set("trust proxy", /^\d+$/.test(trustProxy) ? Number(trustProxy) : trustProxy === "true" ? true : trustProxy === "false" ? false : trustProxy);
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  // Campus Wi-Fi often puts many students behind one IP; raise RATE_LIMIT_MAX if needed.
  // Development allows more, since testers reload pages constantly.
  max: Number(process.env.RATE_LIMIT_MAX) || (process.env.NODE_ENV === "production" ? 300 : 1500),
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many requests, please try again later." },
  // Open tabs poll these every few seconds; they need a login and are small indexed queries.
  skip: (req) => req.method === "GET" && ["/api/notifications/summary", "/api/messages/summary"].includes(req.path),
});
app.use(limiter);

// Stricter limit for password-guessing targets
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: { error: "Too many attempts. Please wait 15 minutes and try again." },
});
// Prefix match: also covers /login/verify, /login/resend and /email/* (code guessing and email spam).
app.use(["/api/auth/login", "/api/auth/register", "/api/auth/password", "/api/auth/email", "/api/auth/forgot"], authLimiter);
app.use("/api/product-images", express.static(productPhotoDirectory, { dotfiles: "deny", index: false, maxAge: "1d" }));

// ── Premium expiry ───────────────────────────────────────────────────────────
// Premium with an end date drops back to Free on its own. A normal server checks
// every 10 minutes on a timer (below); serverless hosts like Vercel have no
// long-running timer, so there incoming requests start the check instead, at
// most once every 10 minutes per running instance.
const EXPIRY_INTERVAL = 10 * 60 * 1000;
const expirePremium = () => planStore.expireDue().catch((error) => console.error("[plans] Expiry check failed:", error.message));
const serverless = Boolean(process.env.VERCEL);
let lastExpiryCheck = 0;
if (serverless) {
  app.use((_req, _res, next) => {
    if (Date.now() - lastExpiryCheck > EXPIRY_INTERVAL) {
      lastExpiryCheck = Date.now();
      expirePremium();
    }
    next();
  });
}

// ── Health check ─────────────────────────────────────────────────────────────
app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

// ── Routes ───────────────────────────────────────────────────────────────────
app.use("/api/auth", authRoutes);
app.use("/api/pos", posRoutes);
app.use("/api/cart", cartRoutes);
app.use("/api/messages", messageRoutes);
app.use("/api/analytics", analyticsRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/plans", planRoutes);
app.use("/api/reviews", reviewRoutes);
app.use("/api/favorites", favoriteRoutes);
app.use("/api/behavior", behaviorRoutes);
app.use("/api/products", productRoutes);
app.use("/api/stalls", stallRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/stats", statsRoutes);
app.use("/api", eventRoutes);

// ── 404 handler ──────────────────────────────────────────────────────────────
app.use((_req, res) => {
  res.status(404).json({ error: "Route not found" });
});

// ── Global error handler ─────────────────────────────────────────────────────
app.use((err, _req, res, _next) => {
  let status = err.status || err.statusCode || 500;
  // Stores throw plain "X not found" errors without a status
  if (status === 500 && /not found/i.test(err.message || "")) status = 404;
  if (status >= 500) console.error("[ERROR]", err);
  // Never expose internal error details to clients (unless the message was written for them)
  const message = status >= 500 && !err.expose ? "Internal server error" : err.message || "Request failed";
  // Cooldowns (e.g. after wrong passwords) tell the client how long to wait.
  if (err.retryAfter) {
    res.set("Retry-After", String(err.retryAfter));
    return res.status(status).json({ error: message, retry_after: err.retryAfter });
  }
  res.status(status).json({ error: message, ...(err.code && typeof err.code === "string" && status < 500 ? { code: err.code } : {}) });
});

if (serverless) {
  // Vercel runs the exported app per request (see api/index.js); there is no server to start.
  // The database connects on the first query, and the schema is applied then.
  if (!usingSupabaseStorage()) console.warn("[photos] PHOTO_STORAGE is not supabase: uploaded photos would be lost. Set PHOTO_STORAGE=supabase.");
} else {
  // Connect and apply the schema before accepting requests.
  ready()
    .then(() => {
      app.listen(PORT, () => {
        console.log(`Server running on port ${PORT} (database: ${databaseLabel()}, photos: ${usingSupabaseStorage() ? "Supabase Storage" : "local disk"})`);
        checkEmailConfig();
        expirePremium();
        setInterval(expirePremium, EXPIRY_INTERVAL).unref();
        if (process.env.NODE_ENV === "production" && !usingSupabaseStorage()) {
          console.warn("[photos] Product photos are stored on local disk and will be lost if this host's disk is reset. Set PHOTO_STORAGE=supabase.");
        }
      });
    })
    .catch((error) => {
      console.error("[db] Unable to start:", error.message);
      process.exit(1);
    });
}

export default app;
