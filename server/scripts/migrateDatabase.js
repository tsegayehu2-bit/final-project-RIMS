import "dotenv/config";
import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { closeDatabaseConnection, db, pool } from "../db/index.js";

if (!db || !pool) throw new Error("Set DATABASE_URL in server/.env before running database migrations");

try {
  await migrate(db, { migrationsFolder: fileURLToPath(new URL("../db/migrations", import.meta.url)) });
  console.log("PostgreSQL migrations applied");
} finally {
  await closeDatabaseConnection();
}
