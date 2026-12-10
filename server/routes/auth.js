import { Router } from "express";
import { body, validationResult } from "express-validator";
import jwt from "jsonwebtoken";
import { createHash, randomBytes } from "node:crypto";
import nodemailer from "nodemailer";
import bcrypt from "bcryptjs";
import { and, eq, gt } from "drizzle-orm";
import { db } from "../db/index.js";
import { passwordResets, users } from "../db/schema.js";
import { authenticate } from "../middleware/auth.js";

const router = Router();
const cookieOptions = (rememberMe = false) => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: process.env.NODE_ENV === "production" ? "none" : "strict",
  maxAge: rememberMe ? 30 * 24 * 60 * 60 * 1000 : 24 * 60 * 60 * 1000
});
const publicUser = (user) => ({
  id: user.id,
  name: user.name,
  email: user.email,
  role: user.role,
  department: user.department,
  phone: user.phone
});
const issueToken = (user, res, rememberMe = false) => {
  const token = jwt.sign({ sub: user.id, ver: user.authVersion || 0 }, process.env.JWT_SECRET, { expiresIn: rememberMe ? "30d" : process.env.JWT_EXPIRES_IN || "1d" });
  res.cookie("token", token, cookieOptions(rememberMe));
  return token;
};
const validate = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ message: "Invalid input", errors: errors.array() });
  next();
};
const resetEmailConfigured = () => ["SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASSWORD", "SMTP_FROM", "CLIENT_URL"].every((key) => process.env[key]);
const hashResetToken = (token) => createHash("sha256").update(token).digest("hex");
const clearTokenCookie = (res) => res.clearCookie("token", {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: process.env.NODE_ENV === "production" ? "none" : "strict"
});

router.post("/register", [
  body("name").trim().isLength({ min: 2, max: 120 }),
  body("email").trim().isEmail().normalizeEmail(),
  body("password").isLength({ min: 8 }).withMessage("Password must contain at least 8 characters"),
  body("department").optional().trim().isLength({ max: 120 }),
  validate
], async (req, res, next) => {
  try {
    const { name, email, password, department, phone } = req.body;
    const [user] = await db.insert(users).values({
      name, email, password: await bcrypt.hash(password, 12), department, phone, role: "principal_investigator"
    }).returning();
    issueToken(user, res);
    res.status(201).json({ user: publicUser(user) });
  } catch (error) { next(error); }
});

router.post("/login", [
  body("email").trim().isEmail().normalizeEmail(),
  body("password").isString().notEmpty(),
  body("rememberMe").optional().isBoolean(),
  validate
], async (req, res, next) => {
  try {
    const [user] = await db.select().from(users).where(eq(users.email, req.body.email)).limit(1);
    if (!user || !user.isActive || !(await bcrypt.compare(req.body.password, user.password))) {
      return res.status(401).json({ message: "Email or password is incorrect" });
    }
    issueToken(user, res, req.body.rememberMe === true);
    res.json({ user: publicUser(user) });
  } catch (error) { next(error); }
});

router.post("/logout", (_req, res) => {
  clearTokenCookie(res);
  res.json({ message: "Signed out" });
});

router.get("/me", authenticate, (req, res) => res.json({ user: publicUser(req.user) }));

router.patch("/profile", authenticate, [
  body("name").optional().trim().isLength({ min: 2, max: 120 }),
  body("department").optional({ values: "falsy" }).trim().isLength({ max: 120 }),
  body("phone").optional({ values: "falsy" }).trim().isLength({ max: 40 }),
  validate
], async (req, res, next) => {
  try {
    const updates = Object.fromEntries(["name", "department", "phone"]
      .filter((key) => req.body[key] !== undefined)
      .map((key) => [key, req.body[key]]));
    const [user] = await db.update(users).set({ ...updates, updatedAt: new Date() })
      .where(eq(users.id, req.user.id)).returning();
    res.json({ user: publicUser(user) });
  } catch (error) { next(error); }
});

router.post("/change-password", authenticate, [
  body("currentPassword").isString().notEmpty(),
  body("newPassword").isString().isLength({ min: 8, max: 200 }),
  validate
], async (req, res, next) => {
  try {
    if (!(await bcrypt.compare(req.body.currentPassword, req.user.password))) {
      return res.status(400).json({ message: "Current password is incorrect" });
    }
    await db.update(users).set({
      password: await bcrypt.hash(req.body.newPassword, 12),
      authVersion: req.user.authVersion + 1,
      updatedAt: new Date()
    }).where(eq(users.id, req.user.id));
    clearTokenCookie(res);
    res.json({ message: "Password changed. Sign in again with your new password." });
  } catch (error) { next(error); }
});

router.post("/forgot-password", [
  body("email").trim().isEmail().normalizeEmail(),
  validate
], async (req, res, next) => {
  try {
    if (!resetEmailConfigured()) {
      return res.status(503).json({ message: "Password recovery email is not configured. Contact a system administrator." });
    }
    const [user] = await db.select().from(users)
      .where(and(eq(users.email, req.body.email), eq(users.isActive, true))).limit(1);
    if (user) {
      const token = randomBytes(32).toString("base64url");
      await db.insert(passwordResets).values({
        user: user.id,
        tokenHash: hashResetToken(token),
        expiresAt: new Date(Date.now() + 30 * 60 * 1000)
      }).onConflictDoUpdate({
        target: passwordResets.user,
        set: { tokenHash: hashResetToken(token), expiresAt: new Date(Date.now() + 30 * 60 * 1000), updatedAt: new Date() }
      });
      const transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: Number(process.env.SMTP_PORT),
        secure: process.env.SMTP_SECURE === "true",
        auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD }
      });
      const link = new URL("/reset-password", process.env.CLIENT_URL);
      link.searchParams.set("token", token);
      await transporter.sendMail({
        from: process.env.SMTP_FROM,
        to: user.email,
        subject: "Reset your MAU-RIMS password",
        text: `Use this link within 30 minutes to reset your MAU-RIMS password: ${link.toString()}`
      });
    }
    res.json({ message: "If an active account matches that email, a password reset link has been sent." });
  } catch (error) { next(error); }
});

router.post("/reset-password", [
  body("token").isString().isLength({ min: 32, max: 128 }),
  body("password").isString().isLength({ min: 8, max: 200 }),
  validate
], async (req, res, next) => {
  try {
    const [reset] = await db.select().from(passwordResets).where(and(
      eq(passwordResets.tokenHash, hashResetToken(req.body.token)),
      gt(passwordResets.expiresAt, new Date())
    )).limit(1);
    if (!reset) return res.status(400).json({ message: "The reset link is invalid or has expired" });
    const [user] = await db.select().from(users)
      .where(and(eq(users.id, reset.user), eq(users.isActive, true))).limit(1);
    if (!user) {
      await db.delete(passwordResets).where(eq(passwordResets.id, reset.id));
      return res.status(400).json({ message: "The reset link is invalid or has expired" });
    }
    await db.transaction(async (tx) => {
      await tx.update(users).set({
        password: await bcrypt.hash(req.body.password, 12),
        authVersion: user.authVersion + 1,
        updatedAt: new Date()
      }).where(eq(users.id, user.id));
      await tx.delete(passwordResets).where(eq(passwordResets.id, reset.id));
    });
    res.json({ message: "Password reset successfully. You can now sign in." });
  } catch (error) { next(error); }
});

export default router;
