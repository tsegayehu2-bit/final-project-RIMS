import "dotenv/config";
import { createHash } from "node:crypto";
import { MongoClient } from "mongodb";
import { and, eq, inArray } from "drizzle-orm";
import { closeDatabaseConnection, db, pool } from "../db/index.js";
import * as pg from "../db/schema.js";

const mongoUri = process.env.MONGODB_URI || process.env.MONGO_URI;
if (!mongoUri) throw new Error("Set MONGODB_URI in server/.env to run the read-only source import");
if (!db || !pool || !process.env.DATABASE_URL) throw new Error("Set DATABASE_URL in server/.env to select the PostgreSQL target");

const collectionMap = {
  users: pg.users,
  passwordresets: pg.passwordResets,
  researchers: pg.researchers,
  campuses: pg.campuses,
  campus: pg.campuses,
  colleges: pg.colleges,
  departments: pg.departments,
  researchareas: pg.researchAreas,
  proposals: pg.proposals,
  reviews: pg.reviews,
  ethicsapplications: pg.ethicsApplications,
  projects: pg.projects,
  projectmembers: pg.projectMembers,
  progressreports: pg.progressReports,
  milestones: pg.milestones,
  budgets: pg.budgets,
  fundingopportunities: pg.fundingOpportunities,
  grantapplications: pg.grantApplications,
  expenditures: pg.expenditures,
  documents: pg.documents,
  publications: pg.publications,
  announcements: pg.announcements,
  collaborations: pg.collaborations,
  notifications: pg.notifications,
  activities: pg.activities,
  auditlogs: pg.auditLogs,
  systemsettings: pg.systemSettings
};

const fieldsByCollection = {
  users: ["name", "email", "password", "role", "department", "phone", "isActive", "authVersion"],
  passwordresets: ["tokenHash", "expiresAt"],
  researchers: ["employeeId", "profilePhotoUrl", "college", "department", "campus", "academicRank", "specialization", "biography", "qualifications", "researchInterests", "experience", "orcid"],
  campuses: ["name", "code", "location", "description", "contactEmail", "phone", "status"],
  campus: ["name", "code", "location", "description", "contactEmail", "phone", "status"],
  colleges: ["name", "campus"],
  departments: ["name", "college", "campus"],
  researchareas: ["name", "active"],
  proposals: ["title", "proposalNumber", "abstract", "researchArea", "college", "department", "coInvestigators", "background", "problemStatement", "generalObjective", "specificObjectives", "methodology", "expectedOutcomes", "keywords", "startDate", "endDate", "status", "requestedBudget"],
  reviews: ["stage", "decision", "comments"],
  ethicsapplications: ["title", "riskLevel", "participantInformation", "status", "decision", "comments", "certificateNumber"],
  projects: ["title", "projectNumber", "approvedBudget", "fundingSource", "deliverables", "objectives", "startDate", "endDate", "status", "progress"],
  projectmembers: ["role"],
  progressreports: ["title", "period", "progress", "accomplishments", "challenges", "nextSteps", "feedback", "status"],
  milestones: ["title", "dueDate", "completedAt", "status"],
  budgets: ["title", "amount", "category", "fundingSource", "fiscalYear"],
  fundingopportunities: ["title", "fundingSource", "amount", "openDate", "deadline", "eligibility", "status"],
  grantapplications: ["title", "requestedAmount", "status", "submittedAt"],
  expenditures: ["title", "amount", "category", "incurredAt", "status", "reviewedAt", "reviewComment"],
  documents: ["originalName", "storedName", "mimeType", "size", "category", "relatedType", "versionGroup", "version", "isLatest", "access"],
  publications: ["title", "authors", "journal", "year", "doi", "type", "abstract", "keywords"],
  announcements: ["title", "body", "status", "publishedAt", "expiresAt"],
  collaborations: ["title", "partnerInstitution", "agreementDate", "contactEmail", "status"],
  notifications: ["message", "readAt", "link"],
  activities: ["action", "targetType"],
  auditlogs: ["action", "targetType", "ip", "details"],
  systemsettings: ["key", "value"]
};

const referencesByCollection = {
  passwordresets: { user: "users" },
  researchers: { user: "users" },
  proposals: { attachment: "documents" },
  reviews: { proposal: "proposals", reviewer: "users" },
  ethicsapplications: { project: "projects", proposal: "proposals", consentDocument: "documents" },
  projects: { proposal: "proposals", principalInvestigator: "users" },
  projectmembers: { project: "projects", user: "users", addedBy: "users", owner: "users", createdBy: "users" },
  progressreports: { project: "projects" },
  milestones: { project: "projects" },
  budgets: { project: "projects" },
  grantapplications: { opportunity: "fundingopportunities", proposal: "proposals", applicant: "users" },
  expenditures: { project: "projects", budget: "budgets", reviewedBy: "users", receiptDocument: "documents" },
  documents: { previousVersion: "documents" },
  collaborations: { project: "projects" },
  notifications: { recipient: "users" },
  auditlogs: { actor: "users" }
};

const referenceSets = new Map();
const missingReferences = new Map();
const safeDate = (value) => {
  if (!value) return null;
  const result = value instanceof Date ? value : new Date(value);
  return Number.isNaN(result.getTime()) ? null : result;
};
const idFor = (value) => {
  if (value === undefined || value === null) return null;
  const hex = createHash("sha256").update(String(value)).digest("hex").slice(0, 32).split("");
  hex[12] = "5";
  hex[16] = ((parseInt(hex[16], 16) & 3) | 8).toString(16);
  const raw = hex.join("");
  return `${raw.slice(0, 8)}-${raw.slice(8, 12)}-${raw.slice(12, 16)}-${raw.slice(16, 20)}-${raw.slice(20)}`;
};
const cleanJson = (value) => JSON.parse(JSON.stringify(value, (_key, item) => {
  if (item && typeof item === "object" && (item._bsontype === "ObjectId" || item._bsontype === "Decimal128")) return String(item);
  return item;
}));
const getReference = (collection, value, { required = false } = {}) => {
  if (value === undefined || value === null) {
    if (required) throw new Error(`Missing required ${collection} reference in the source data`);
    return null;
  }
  const key = String(value);
  if (!referenceSets.get(collection)?.has(key)) {
    const count = missingReferences.get(collection) || 0;
    missingReferences.set(collection, count + 1);
    if (required) throw new Error(`A required ${collection} reference is missing from the source database`);
    return null;
  }
  return idFor(value);
};
const rowId = (document) => idFor(document._id);
const commonFields = (document, collection) => {
  const createdAt = safeDate(document.createdAt) || new Date();
  const table = collectionMap[collection];
  const row = {
    id: rowId(document),
    createdAt,
    updatedAt: safeDate(document.updatedAt) || createdAt
  };
  if (table.owner && document.owner !== undefined) row.owner = getReference("users", document.owner);
  if (table.createdBy && document.createdBy !== undefined) row.createdBy = getReference("users", document.createdBy);
  if (table.title && document.title !== undefined) row.title = document.title;
  if (table.description && document.description !== undefined) row.description = document.description;
  if (referencesByCollection[collection]) {
    for (const [field, target] of Object.entries(referencesByCollection[collection])) {
      if (document[field] !== undefined) {
        row[field] = getReference(target, document[field], {
          required: ["user", "project", "opportunity", "applicant", "proposal"].includes(field)
          && ["passwordresets", "researchers", "reviews", "projectmembers", "progressreports", "milestones", "budgets", "grantapplications", "expenditures", "notifications"].includes(collection)
        });
      }
    }
  }
  if (document.targetId && ["activities", "auditlogs"].includes(collection)) row.targetId = idFor(document.targetId);
  if (collection === "documents" && document.relatedId) row.relatedId = idFor(document.relatedId);
  for (const field of fieldsByCollection[collection] || []) {
    const value = document[field];
    if (value === undefined) continue;
    if (["expiresAt", "startDate", "endDate", "dueDate", "completedAt", "openDate", "deadline", "submittedAt", "incurredAt", "reviewedAt", "publishedAt", "agreementDate", "readAt"].includes(field)) {
      row[field] = safeDate(value);
    } else if (["amount", "requestedAmount", "approvedBudget", "requestedBudget"].includes(field) && value !== null) {
      const number = Number(value);
      if (!Number.isFinite(number)) throw new Error(`Invalid numeric ${field} on ${collection} ${String(document._id)}`);
      row[field] = number;
    } else if (["qualifications", "researchInterests", "coInvestigators", "specificObjectives", "keywords", "deliverables", "objectives", "authors", "value"].includes(field)) {
      row[field] = cleanJson(value);
    } else if (field === "email" && collection === "users") {
      row[field] = String(value).trim().toLowerCase();
    } else if (field === "code" && collection === "campuses") {
      row[field] = String(value).trim().toUpperCase();
    } else {
      row[field] = value;
    }
  }
  return row;
};

async function upsert(table, row) {
  const { id, ...updates } = row;
  await db.insert(table).values(row).onConflictDoUpdate({ target: table.id, set: updates });
}

async function migrateCollection(collectionName, documents) {
  const table = collectionMap[collectionName];
  if (!table) return 0;
  const sorted = collectionName === "documents"
    ? documents.sort((a, b) => Number(a.version || 1) - Number(b.version || 1))
    : documents;
  for (const document of sorted) {
    const row = commonFields(document, collectionName);
    if (collectionName === "passwordresets") row.tokenHash = document.tokenHash;
    if (collectionName === "systemsettings" && document.value !== undefined) row.value = cleanJson(document.value);
    if (collectionName === "documents" && document.relatedId) row.relatedId = idFor(document.relatedId);
    if (collectionName === "projectmembers") {
      const { id, ...updates } = row;
      await db.insert(table).values(row).onConflictDoUpdate({
        target: [pg.projectMembers.project, pg.projectMembers.user],
        set: updates
      });
    } else {
      await upsert(table, row);
    }
    if (collectionName === "projects" && Array.isArray(document.members)) {
      for (let index = 0; index < document.members.length; index += 1) {
        const memberId = getReference("users", document.members[index]);
        if (!memberId) continue;
        const member = await db.select({ id: pg.projectMembers.id }).from(pg.projectMembers).where(and(
          eq(pg.projectMembers.project, row.id), eq(pg.projectMembers.user, memberId)
        )).limit(1);
        if (!member.length) {
          await db.insert(pg.projectMembers).values({
            id: idFor(`${String(document._id)}:embedded-member:${String(document.members[index])}`),
            project: row.id, user: memberId, role: "co_researcher", owner: row.principalInvestigator,
            createdBy: row.createdBy, createdAt: row.createdAt, updatedAt: row.updatedAt
          });
        }
      }
    }
    if (collectionName === "proposals") {
      await db.delete(pg.proposalAssignments).where(eq(pg.proposalAssignments.proposal, row.id));
      await db.delete(pg.proposalHistory).where(eq(pg.proposalHistory.proposal, row.id));
      if (Array.isArray(document.assignments)) {
        for (let index = 0; index < document.assignments.length; index += 1) {
          const entry = document.assignments[index];
          const reviewer = getReference("users", entry.reviewer, { required: true });
          await upsert(pg.proposalAssignments, {
            id: idFor(`${String(document._id)}:assignment:${index}`), proposal: row.id, reviewer,
            stage: entry.stage, assignedBy: getReference("users", entry.assignedBy),
            assignedAt: safeDate(entry.assignedAt) || row.createdAt, createdAt: row.createdAt, updatedAt: row.updatedAt
          });
        }
      }
      if (Array.isArray(document.history)) {
        for (let index = 0; index < document.history.length; index += 1) {
          const entry = document.history[index];
          await upsert(pg.proposalHistory, {
            id: idFor(`${String(document._id)}:history:${index}`), proposal: row.id, actor: getReference("users", entry.actor),
            action: entry.action || null, comment: entry.comment || null, at: safeDate(entry.at) || row.createdAt,
            createdAt: row.createdAt, updatedAt: row.updatedAt
          });
        }
      }
    }
    if (collectionName === "ethicsapplications") {
      await db.delete(pg.ethicsAssignments).where(eq(pg.ethicsAssignments.application, row.id));
      await db.delete(pg.ethicsReviewHistory).where(eq(pg.ethicsReviewHistory.application, row.id));
      for (const [index, reviewer] of (document.assignedReviewers || []).entries()) {
        const reviewerId = getReference("users", reviewer, { required: true });
        await upsert(pg.ethicsAssignments, {
          id: idFor(`${String(document._id)}:ethics-assignment:${index}`), application: row.id, reviewer: reviewerId,
          createdAt: row.createdAt, updatedAt: row.updatedAt
        });
      }
      for (const [index, entry] of (document.reviewHistory || []).entries()) {
        await upsert(pg.ethicsReviewHistory, {
          id: idFor(`${String(document._id)}:ethics-history:${index}`), application: row.id,
          reviewer: getReference("users", entry.reviewer), decision: entry.decision || null, comments: entry.comments || null,
          at: safeDate(entry.at) || row.createdAt, createdAt: row.createdAt, updatedAt: row.updatedAt
        });
      }
    }
    if (collectionName === "grantapplications") {
      await db.delete(pg.grantApplicationHistory).where(eq(pg.grantApplicationHistory.application, row.id));
      for (const [index, entry] of (document.history || []).entries()) {
        await upsert(pg.grantApplicationHistory, {
          id: idFor(`${String(document._id)}:grant-history:${index}`), application: row.id,
          actor: getReference("users", entry.actor), status: entry.status || null, comments: entry.comments || null,
          at: safeDate(entry.at) || row.createdAt, createdAt: row.createdAt, updatedAt: row.updatedAt
        });
      }
    }
  }
  return documents.length;
}

async function verifyCounts(sources) {
  const results = [];
  for (const [collectionName, source] of Object.entries(sources)) {
    const table = collectionMap[collectionName];
    const ids = source.map(rowId);
    let found = 0;
    for (let offset = 0; offset < ids.length; offset += 500) {
      const chunk = ids.slice(offset, offset + 500);
      if (!chunk.length) continue;
      found += (await db.select({ id: table.id }).from(table).where(inArray(table.id, chunk))).length;
    }
    if (found !== source.length) throw new Error(`Count verification failed for ${collectionName}: expected ${source.length}, found ${found}`);
    results.push(`${collectionName}: ${found}`);
  }
  return results;
}

const client = new MongoClient(mongoUri, { readPreference: "secondaryPreferred" });
try {
  await client.connect();
  const database = client.db();
  const listed = await database.listCollections({}, { nameOnly: true }).toArray();
  const collectionNames = listed.map(({ name }) => name).filter((name) => !name.startsWith("system."));
  const sources = {};
  for (const name of collectionNames) {
    sources[name] = await database.collection(name).find({}).toArray();
    referenceSets.set(name, new Set(sources[name].map((document) => String(document._id))));
  }
  const unsupported = collectionNames.filter((name) => !collectionMap[name] && sources[name].length > 0);
  if (unsupported.length) throw new Error(`Unmapped MongoDB collections with data prevent a complete import: ${unsupported.join(", ")}`);
  for (const name of collectionNames.filter((collection) => !collectionMap[collection])) {
    console.log(`Skipped unmapped empty collection ${name}`);
  }
  const collectionOrder = [
    "users", "documents", "passwordresets", "campuses", "campus", "colleges", "departments",
    "researchareas", "researchers", "proposals", "reviews", "projects", "projectmembers",
    "progressreports", "milestones", "budgets", "fundingopportunities",
    "grantapplications", "expenditures", "ethicsapplications", "publications",
    "announcements", "collaborations", "notifications", "activities", "auditlogs", "systemsettings"
  ];
  for (const name of collectionOrder) {
    if (sources[name]) {
      await migrateCollection(name, sources[name]);
      console.log(`Imported ${sources[name].length} ${name} records`);
    }
  }
  const verified = await verifyCounts(sources);
  console.log(`Verified source-to-PostgreSQL IDs: ${verified.join(", ") || "no source collections found"}`);
  for (const [collection, total] of missingReferences) {
    console.warn(`Set ${total} dangling optional reference(s) to NULL for ${collection}`);
  }
} finally {
  await client.close();
  await closeDatabaseConnection();
}
