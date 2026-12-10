import { checkDatabaseConnection } from "../db/index.js";

export default async function connectDatabase() {
  await checkDatabaseConnection();
  console.log("Neon PostgreSQL connection established");
}
