import { Router } from "express";
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import multer from "multer";
import { and, count, desc, eq, ilike, inArray, or } from "drizzle-orm";
import { db } from "../db/index.js";
import { documents, projectMembers, projects } from "../db/schema.js";
import { authenticate } from "../middleware/auth.js";

const router = Router();
const uploadDirectory = path.resolve(process.cwd(), process.env.UPLOAD_DIR || "uploads");
fs.mkdirSync(uploadDirectory, { recursive: true });
const allowedTypes = new Set(["application/pdf", "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"]);
const allowedExtensions = new Set([".pdf", ".doc", ".docx"]);
const storage = multer.diskStorage({
  destination: (_req, _file, callback) => callback(null, uploadDirectory),
  filename: (_req, file, callback) => callback(null, `${randomUUID()}${path.extname(file.originalname).toLowerCase()}`)
});
const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, callback) => {
    const accepted = allowedTypes.has(file.mimetype) && allowedExtensions.has(path.extname(file.originalname).toLowerCase());
    callback(accepted ? null : Object.assign(new Error("Only PDF, DOC, and DOCX files are allowed"), { status: 400 }), accepted);
  }
});
const toItem = (row) => {
  const { id, ...record } = row;
  return { ...record, _id: id };
};
const findProject = (id) => db.select().from(projects).where(eq(projects.id, id)).limit(1).then(([row]) => row || null);
const projectMember = (projectId, userId) => db.select().from(projectMembers).where(and(
  eq(projectMembers.project, projectId), eq(projectMembers.user, userId)
)).limit(1).then(([row]) => row || null);

async function validateFileSignature(file) {
  const handle = await fs.promises.open(file.path, "r");
  try {
    const signature = Buffer.alloc(8);
    const { bytesRead } = await handle.read(signature, 0, signature.length, 0);
    const header = signature.subarray(0, bytesRead);
    if (file.mimetype === "application/pdf") return header.subarray(0, 5).toString() === "%PDF-";
    if (file.mimetype === "application/msword") return header.subarray(0, 4).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0]));
    if (file.mimetype === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") {
      return header.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
    }
    return false;
  } finally { await handle.close(); }
}

router.post("/", authenticate, upload.single("file"), async (req, res, next) => {
  let created;
  let previousVersion;
  try {
    if (!req.file) return res.status(400).json({ message: "A document file is required" });
    if (!await validateFileSignature(req.file)) {
      await fs.promises.unlink(req.file.path);
      return res.status(400).json({ message: "The uploaded file content does not match its document type" });
    }
    if (req.body.relatedType === "Project" && req.body.relatedId) {
      const project = await findProject(req.body.relatedId);
      const allowed = project && (project.principalInvestigator === req.user.id
        || await projectMember(project.id, req.user.id)
        || ["super_admin", "directorate_admin", "research_coordinator"].includes(req.user.role));
      if (!allowed) {
        await fs.promises.unlink(req.file.path);
        return res.status(403).json({ message: "You cannot attach a document to this project" });
      }
    }
    let access = "private";
    if (req.body.access === "university" && ["super_admin", "directorate_admin"].includes(req.user.role)) access = "university";
    if (req.body.access === "project" && req.body.relatedType === "Project" && req.body.relatedId) access = "project";
    let version = 1;
    if (req.body.previousVersionId) {
      [previousVersion] = await db.select().from(documents).where(and(
        eq(documents.id, req.body.previousVersionId), eq(documents.owner, req.user.id), eq(documents.isLatest, true)
      )).limit(1);
      if (!previousVersion) {
        await fs.promises.unlink(req.file.path);
        return res.status(404).json({ message: "Latest document version not found" });
      }
      if (previousVersion.relatedId !== (req.body.relatedId || null) || previousVersion.category !== (req.body.category || null)) {
        await fs.promises.unlink(req.file.path);
        return res.status(400).json({ message: "A new version must keep the original document category and project" });
      }
      version = previousVersion.version + 1;
    }
    const versionGroup = previousVersion?.versionGroup || randomUUID();
    created = await db.transaction(async (tx) => {
      const [row] = await tx.insert(documents).values({
        originalName: path.basename(req.file.originalname),
        storedName: req.file.filename,
        mimeType: req.file.mimetype,
        size: req.file.size,
        category: req.body.category || null,
        relatedType: req.body.relatedType || null,
        relatedId: req.body.relatedId || null,
        previousVersion: previousVersion?.id || null,
        versionGroup,
        version,
        access,
        owner: req.user.id,
        createdBy: req.user.id
      }).returning();
      if (previousVersion) {
        await tx.update(documents).set({ isLatest: false, updatedAt: new Date() })
          .where(and(eq(documents.versionGroup, previousVersion.versionGroup), eq(documents.isLatest, true)));
      }
      return row;
    });
    res.status(201).json({ item: toItem(created) });
  } catch (error) {
    if (req.file) await fs.promises.unlink(req.file.path).catch((unlinkError) => console.error("Could not remove rejected upload", unlinkError));
    next(error);
  }
});

router.get("/", authenticate, async (req, res, next) => {
  try {
    const isPrivileged = ["super_admin", "directorate_admin", "research_coordinator"].includes(req.user.role);
    const projectIds = isPrivileged ? [] : (await db.select({ id: projects.id }).from(projects).where(or(
      eq(projects.principalInvestigator, req.user.id),
      inArray(projects.id, db.select({ project: projectMembers.project }).from(projectMembers).where(eq(projectMembers.user, req.user.id)))
    ))).map(({ id }) => id);
    const visibility = isPrivileged ? undefined : or(
      eq(documents.owner, req.user.id),
      eq(documents.access, "university"),
      projectIds.length ? and(eq(documents.access, "project"), inArray(documents.relatedId, projectIds)) : undefined
    );
    const filters = [eq(documents.isLatest, true)];
    if (visibility) filters.push(visibility);
    if (req.query.search) {
      const pattern = `%${String(req.query.search).slice(0, 100)}%`;
      filters.push(or(ilike(documents.originalName, pattern), ilike(documents.category, pattern)));
    }
    const page = Math.max(Number.parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 20, 1), 100);
    const filter = and(...filters);
    const [rows, [totalRow]] = await Promise.all([
      db.select().from(documents).where(filter).orderBy(desc(documents.createdAt)).offset((page - 1) * limit).limit(limit),
      db.select({ total: count() }).from(documents).where(filter)
    ]);
    const total = Number(totalRow.total);
    res.json({ items: rows.map(toItem), page, limit, total, pages: Math.ceil(total / limit) });
  } catch (error) { next(error); }
});

async function canReadDocument(user, item) {
  const isOwner = String(item.owner) === String(user.id);
  const isAdmin = ["super_admin", "directorate_admin", "research_coordinator"].includes(user.role);
  if (isOwner || isAdmin || item.access === "university") return true;
  if (item.access === "project" && item.relatedType === "Project" && item.relatedId) {
    const project = await findProject(item.relatedId);
    return Boolean(project && (project.principalInvestigator === user.id || await projectMember(project.id, user.id)));
  }
  return false;
}

router.get("/:id/versions", authenticate, async (req, res, next) => {
  try {
    const [document] = await db.select().from(documents).where(eq(documents.id, req.params.id)).limit(1);
    if (!document) return res.status(404).json({ message: "Document not found" });
    if (!await canReadDocument(req.user, document)) return res.status(403).json({ message: "You cannot access this document" });
    const items = await db.select().from(documents).where(eq(documents.versionGroup, document.versionGroup)).orderBy(desc(documents.version));
    res.json({ items: items.map(toItem) });
  } catch (error) { next(error); }
});

router.get("/:id/download", authenticate, async (req, res, next) => {
  try {
    const [item] = await db.select().from(documents).where(eq(documents.id, req.params.id)).limit(1);
    if (!item) return res.status(404).json({ message: "Document not found" });
    if (!await canReadDocument(req.user, item)) return res.status(403).json({ message: "You cannot access this document" });
    res.download(path.join(uploadDirectory, item.storedName), item.originalName, (error) => {
      if (error && !res.headersSent) next(error);
    });
  } catch (error) { next(error); }
});

router.delete("/:id", authenticate, async (req, res, next) => {
  try {
    const [item] = await db.select().from(documents).where(eq(documents.id, req.params.id)).limit(1);
    if (!item) return res.status(404).json({ message: "Document not found" });
    if (String(item.owner) !== String(req.user.id) && !["super_admin", "directorate_admin"].includes(req.user.role)) {
      return res.status(403).json({ message: "You cannot delete this document" });
    }
    await db.delete(documents).where(eq(documents.id, item.id));
    await fs.promises.unlink(path.join(uploadDirectory, item.storedName)).catch((error) => {
      if (error.code !== "ENOENT") throw error;
    });
    res.json({ message: "Document deleted" });
  } catch (error) { next(error); }
});

export default router;
