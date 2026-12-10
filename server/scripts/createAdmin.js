import "dotenv/config";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { closeDatabaseConnection, db } from "../db/index.js";
import { users } from "../db/schema.js";

const { ADMIN_NAME, ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
if (!db || !ADMIN_NAME || !ADMIN_EMAIL || !ADMIN_PASSWORD || ADMIN_PASSWORD.length < 12) {
  throw new Error("Set DATABASE_URL, ADMIN_NAME, ADMIN_EMAIL, and ADMIN_PASSWORD (minimum 12 characters) in server/.env");
}

try {
  const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, ADMIN_EMAIL.toLowerCase())).limit(1);
  if (existing) throw new Error("An account with ADMIN_EMAIL already exists");
  await db.insert(users).values({
    name: ADMIN_NAME,
    email: ADMIN_EMAIL.toLowerCase(),
    password: await bcrypt.hash(ADMIN_PASSWORD, 12),
    role: "super_admin"
  });
  console.log(`Created super administrator ${ADMIN_EMAIL}`);
} finally {
  await closeDatabaseConnection();
}
