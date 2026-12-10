import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import rateLimit from "express-rate-limit";
import authRoutes from "./routes/auth.js";
import resourceRoutes from "./routes/resources.js";
import documentRoutes from "./routes/documents.js";
import publicRoutes from "./routes/public.js";
import lifecycleRoutes from "./routes/lifecycle.js";
import { notFound, errorHandler } from "./middleware/errors.js";
import { checkDatabaseConnection } from "./db/index.js";

const app = express();
const defaultLocalOrigins = ["http://localhost:5173", "http://127.0.0.1:5173"];
const normalizeOrigin = (origin) => {
  try {
    return new URL(origin).origin;
  } catch {
    return origin;
  }
};
const isLocalDevOrigin = (origin) => {
  try {
    const { protocol, hostname, port } = new URL(origin);
    if (!["http:", "https:"].includes(protocol)) return false;
    if (!["localhost", "127.0.0.1", "::1"].includes(hostname)) return false;
    return /^517[3-9]$|^518\d$|^4173$/.test(port || "");
  } catch {
    return false;
  }
};
const allowedOrigins = [...new Set([
  ...defaultLocalOrigins,
  ...(process.env.CLIENT_ORIGIN || "").split(",").map((origin) => normalizeOrigin(origin.trim())).filter(Boolean)
])];

app.disable("x-powered-by");
app.use(helmet());
app.use(cors({
  origin(origin, callback) {
    const normalizedOrigin = normalizeOrigin(origin);
    if (!origin || allowedOrigins.includes(normalizedOrigin) || isLocalDevOrigin(normalizedOrigin)) return callback(null, true);
    return callback(null, false);
  },
  credentials: true
}));
app.use((req, res, next) => {
  if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    const origin = req.get("origin");
    const normalizedOrigin = normalizeOrigin(origin);
    if (origin && !allowedOrigins.includes(normalizedOrigin) && !isLocalDevOrigin(normalizedOrigin)) return res.status(403).json({ message: "Request origin is not allowed" });
  }
  next();
});
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());
app.use("/api", rateLimit({ windowMs: 15 * 60 * 1000, limit: 300, standardHeaders: "draft-7", legacyHeaders: false }));
app.use("/api/auth", rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: "draft-7", legacyHeaders: false }));
const databaseHealth = async (req, res) => {
  try {
    await checkDatabaseConnection();
    res.json({
      status: "ok",
      ...(req.path === "/api/health" ? { service: "mau-rims-api" } : {}),
      connectionStatus: "connected",
      databaseProvider: "neon-postgresql",
      databaseAvailable: true
    });
  } catch {
    res.status(503).json({
      status: "unavailable",
      ...(req.path === "/api/health" ? { service: "mau-rims-api" } : {}),
      connectionStatus: "disconnected",
      databaseProvider: "neon-postgresql",
      databaseAvailable: false
    });
  }
};
app.get("/api/health", databaseHealth);
app.get("/api/db/health", databaseHealth);
app.use("/api/public", publicRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/documents", documentRoutes);
app.use("/api/lifecycle", lifecycleRoutes);
app.use("/api", resourceRoutes);
app.use(notFound);
app.use(errorHandler);

export default app;
