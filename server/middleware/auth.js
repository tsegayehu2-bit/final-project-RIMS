import jwt from "jsonwebtoken";
import { eq } from "drizzle-orm";
import { db } from "../db/index.js";
import { users } from "../db/schema.js";

export async function authenticate(req, res, next) {
  try {
    const token = req.cookies?.token || req.get("authorization")?.replace(/^Bearer\s+/i, "");
    if (!token) return res.status(401).json({ message: "Authentication required" });
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    if (typeof payload.sub !== "string") return res.status(401).json({ message: "Invalid or expired authentication token" });
    const [user] = await db.select().from(users).where(eq(users.id, payload.sub)).limit(1);
    if (!user || !user.isActive || payload.ver !== user.authVersion) return res.status(401).json({ message: "Account is unavailable" });
    user._id = user.id;
    req.user = user;
    next();
  } catch (error) {
    if (error.name === "JsonWebTokenError" || error.name === "TokenExpiredError") {
      return res.status(401).json({ message: "Invalid or expired authentication token" });
    }
    if (error.code === "22P02") return res.status(401).json({ message: "Invalid or expired authentication token" });
    next(error);
  }
}

export const authorize = (...roles) => (req, res, next) => {
  if (!req.user || !roles.includes(req.user.role)) return res.status(403).json({ message: "Insufficient permissions" });
  next();
};
