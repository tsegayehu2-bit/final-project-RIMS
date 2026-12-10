import "dotenv/config";
import { eq } from "drizzle-orm";
import { campuses, researchAreas } from "../db/schema.js";
import { closeDatabaseConnection, db } from "../db/index.js";

if (!db) throw new Error("Set DATABASE_URL in server/.env");

const campusRows = [
  { name: "Tulu Awuliya", code: "MAU-TA", location: "Tulu Awuliya", description: "University reference location. Confirm official contact details with the campus office.", contactEmail: "", phone: "", status: "active" },
  { name: "Mekane Selam", code: "MAU-MS", location: "Mekane Selam", description: "University reference location. Confirm official contact details with the campus office.", contactEmail: "", phone: "", status: "active" }
];
const researchAreasList = [
  "Agriculture", "Technology", "Mineral Mining", "Tourism", "Natural Resources",
  "Education", "Health", "Engineering", "Social Sciences", "Environmental Studies"
];

try {
  for (const campus of campusRows) {
    const [existing] = await db.select().from(campuses).where(eq(campuses.name, campus.name)).limit(1);
    if (!existing) {
      await db.insert(campuses).values(campus);
      continue;
    }
    const missingValues = Object.fromEntries(Object.entries(campus)
      .filter(([key]) => key !== "name" && !existing[key]));
    if (Object.keys(missingValues).length) {
      await db.update(campuses).set({ ...missingValues, updatedAt: new Date() }).where(eq(campuses.id, existing.id));
    }
  }
  await db.insert(researchAreas).values(researchAreasList.map((name) => ({ name, active: true })))
    .onConflictDoNothing({ target: researchAreas.name });
  console.log(`Reference data ready: ${campusRows.length} campuses and ${researchAreasList.length} research areas`);
} finally {
  await closeDatabaseConnection();
}
