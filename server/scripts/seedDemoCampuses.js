import "dotenv/config";
import { campuses } from "../db/schema.js";
import { closeDatabaseConnection, db } from "../db/index.js";

if (!db) throw new Error("Set DATABASE_URL in server/.env");

const demoCampuses = [
  {
    name: "Demonstration Campus Alpha",
    code: "DEMO-ALPHA",
    location: "Sample North District",
    description: "Sample campus record for product demonstrations. Replace with verified institutional details.",
    contactEmail: "alpha-campus@example.edu",
    phone: "000-000-0001",
    status: "active"
  },
  {
    name: "Demonstration Campus Beta",
    code: "DEMO-BETA",
    location: "Sample South District",
    description: "Sample campus record for product demonstrations. Replace with verified institutional details.",
    contactEmail: "beta-campus@example.edu",
    phone: "000-000-0002",
    status: "inactive"
  }
];

try {
  const inserted = await db.insert(campuses).values(demoCampuses)
    .onConflictDoNothing({ target: campuses.code }).returning({ id: campuses.id });
  console.log(`Campus demonstration data ready: ${inserted.length} inserted, ${demoCampuses.length - inserted.length} already present`);
} finally {
  await closeDatabaseConnection();
}
