import dotenv from "dotenv";
import { fileURLToPath } from "node:url";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { schema } from "./schema.js";

dotenv.config({ path: fileURLToPath(new URL("../../.env.local", import.meta.url)) });
dotenv.config({ path: fileURLToPath(new URL("../../.env", import.meta.url)) });

export const pool = process.env.DATABASE_URL
  ? new Pool({
    connectionString: process.env.DATABASE_URL.replace(/([?&])sslmode=require(?=&|$)/i, "$1sslmode=verify-full"),
    max: Number(process.env.DATABASE_POOL_MAX || 10),
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    ssl: { rejectUnauthorized: true }
  })
  : null;

export const db = pool ? drizzle(pool, { schema }) : null;

export async function checkDatabaseConnection() {
  if (!pool) throw new Error("DATABASE_URL is required to connect to Neon PostgreSQL");
  await pool.query("select 1");
  return true;
}

export async function closeDatabaseConnection() {
  if (pool) await pool.end();
}
