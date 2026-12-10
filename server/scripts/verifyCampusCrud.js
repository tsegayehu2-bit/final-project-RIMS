import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { activities, auditLogs, campuses, users } from "../db/schema.js";
import { closeDatabaseConnection, db } from "../db/index.js";

const jwtSecret = process.env.JWT_SECRET;
if (!db || !jwtSecret) throw new Error("Set DATABASE_URL and JWT_SECRET in server/.env");

const baseUrl = process.env.MAU_RIMS_API_URL || "http://localhost:5000/api";
const testId = randomUUID().replaceAll("-", "").slice(0, 12).toUpperCase();
let userId;
let campusId;

async function request(path, { method = "GET", token, body } = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body ? { "Content-Type": "application/json" } : {})
    },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  const data = await response.json();
  if (!response.ok) throw new Error(`${method} ${path} failed (${response.status}): ${data.message || "API error"}`);
  return { response, data };
}

try {
  const [user] = await db.insert(users).values({
    name: "Campus CRUD Verification",
    email: `campus-crud-${testId.toLowerCase()}@example.invalid`,
    password: await bcrypt.hash(randomUUID(), 12),
    role: "super_admin"
  }).returning();
  userId = user.id;
  const token = jwt.sign({ sub: user.id, ver: user.authVersion }, jwtSecret, { expiresIn: "5m" });
  const campus = {
    name: `CRUD Verification Campus ${testId}`,
    code: `TEST-${testId}`,
    location: "Automated integration test location",
    description: "Temporary campus record created by the campus CRUD verification script.",
    contactEmail: "campus-crud@example.edu",
    phone: "000-555-0100",
    status: "active"
  };

  const created = await request("/campuses", { method: "POST", token, body: campus });
  assert.equal(created.response.status, 201);
  campusId = created.data.item._id;
  assert.equal(created.data.item.code, campus.code);
  let [persisted] = await db.select().from(campuses).where(eq(campuses.id, campusId));
  assert.equal(persisted.description, campus.description);
  assert.equal(persisted.contactEmail, campus.contactEmail);

  const listed = await request(`/campuses?search=${encodeURIComponent(campus.code)}&sort=name&order=asc`, { token });
  assert.ok(listed.data.items.some((item) => item._id === campusId));

  const updated = await request(`/campuses/${campusId}`, {
    method: "PUT",
    token,
    body: { description: "Updated by the live CRUD verification.", phone: "000-555-0101", status: "inactive" }
  });
  assert.equal(updated.data.item.status, "inactive");
  [persisted] = await db.select().from(campuses).where(eq(campuses.id, campusId));
  assert.equal(persisted.description, "Updated by the live CRUD verification.");
  assert.equal(persisted.phone, "000-555-0101");

  await request(`/campuses/${campusId}`, { method: "DELETE", token });
  campusId = null;
  assert.equal(await db.select().from(campuses).where(eq(campuses.code, campus.code)).then((rows) => rows.length), 0);
  console.log("Campus PostgreSQL/API CRUD verification passed: create, list/read, update, and delete.");
} finally {
  if (campusId) await db.delete(campuses).where(eq(campuses.id, campusId));
  if (userId) {
    await db.delete(auditLogs).where(eq(auditLogs.actor, userId));
    await db.delete(activities).where(eq(activities.createdBy, userId));
    await db.delete(users).where(eq(users.id, userId));
  }
  await closeDatabaseConnection();
}
