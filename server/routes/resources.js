import { Router } from "express";
import { randomUUID } from "node:crypto";
import { and, asc, count, desc, eq, gt, ilike, inArray, isNull, ne, or, sql, sum } from "drizzle-orm";
import { body, validationResult } from "express-validator";
import bcrypt from "bcryptjs";
import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";
import { db } from "../db/index.js";
import * as tables from "../db/schema.js";
import { RESOURCES, ROLES } from "../models/index.js";
import { authenticate, authorize } from "../middleware/auth.js";

const router = Router();
router.use(authenticate);
const privileged = ["super_admin", "directorate_admin", "research_coordinator"];
const dashboardProposalStatuses = {
  active: ["submitted", "department_screening", "college_review", "directorate_review", "revision_required"],
  pendingApproval: ["submitted", "department_screening", "college_review", "directorate_review"]
};
const defaultProposalStageRoles = {
  submitted: ["department_coordinator"],
  department_screening: ["college_coordinator"],
  college_review: ["research_coordinator"],
  directorate_review: ["directorate_admin"]
};
const configurableProposalRoles = ["department_coordinator", "college_coordinator", "research_coordinator", "directorate_admin", "super_admin"];
const validateBody = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ message: "Invalid input", errors: errors.array() });
  next();
};
const isPrivileged = (user) => privileged.includes(user.role);
const parsePage = (value, fallback, max) => Math.min(Math.max(Number.parseInt(value, 10) || fallback, 1), max);
const itemRecord = (row) => {
  if (!row) return row;
  const { id, ...record } = row;
  return { ...record, _id: id };
};
const cleanUser = (user) => {
  if (!user) return user;
  const { password, authVersion, id, ...record } = user;
  return { ...record, _id: id };
};
const tableField = (table, name) => table[name] || null;
const one = async (table, filter) => {
  const [row] = await db.select().from(table).where(filter).limit(1);
  return row || null;
};
const countRows = async (table, filter = undefined) => {
  const [row] = await db.select({ value: count() }).from(table).where(filter);
  return Number(row?.value || 0);
};
const insertNotification = (recipient, message, link) => db.insert(tables.notifications).values({ recipient, message, link });

async function getProposalStageRoles() {
  const setting = await one(tables.systemSettings, eq(tables.systemSettings.key, "proposalStageRoles"));
  const stageRoles = { ...defaultProposalStageRoles, ...(setting?.value || {}) };
  if (Object.entries(defaultProposalStageRoles).some(([stage]) => !Array.isArray(stageRoles[stage])
    || stageRoles[stage].length === 0
    || stageRoles[stage].some((role) => !configurableProposalRoles.includes(role)))) {
    throw new Error("Stored proposal workflow configuration is invalid");
  }
  return stageRoles;
}

async function log(req, action, targetType, targetId) {
  await Promise.all([
    db.insert(tables.auditLogs).values({ actor: req.user.id, action, targetType, targetId, ip: req.ip }),
    db.insert(tables.activities).values({ createdBy: req.user.id, action, targetType, targetId })
  ]);
}

function isOwner(resource, user, record) {
  if (isPrivileged(user)) return true;
  if (resource.reviewerWideRead && ["college_coordinator", "department_coordinator"].includes(user.role)) return true;
  if (resource.ethicsReviewerWideRead && user.role === "ethics_reviewer") return true;
  if (!resource.ownerField) return true;
  return String(record[resource.ownerField]) === String(user.id);
}

async function canAccessResource(resource, user, record) {
  if (isOwner(resource, user, record)) return true;
  if (resource.memberField === "projectMembers") {
    const membership = await one(tables.projectMembers, and(
      eq(tables.projectMembers.project, record.id),
      eq(tables.projectMembers.user, user.id)
    ));
    return Boolean(membership);
  }
  return false;
}

async function hydrate(resourceName, rows) {
  if (!rows.length) return [];
  const output = rows.map(itemRecord);
  if (resourceName === "researchers") {
    const ids = [...new Set(rows.map((row) => row.user).filter(Boolean))];
    const related = ids.length ? await db.select().from(tables.users).where(inArray(tables.users.id, ids)) : [];
    const byId = new Map(related.map((user) => [user.id, cleanUser(user)]));
    output.forEach((row) => { row.user = byId.get(row.user) || null; });
  }
  if (resourceName === "proposals") {
    const ids = rows.map((row) => row.id);
    const ownerIds = [...new Set(rows.map((row) => row.owner).filter(Boolean))];
    const [owners, assignments, history] = await Promise.all([
      ownerIds.length ? db.select({ id: tables.users.id, name: tables.users.name }).from(tables.users).where(inArray(tables.users.id, ownerIds)) : [],
      db.select().from(tables.proposalAssignments).where(inArray(tables.proposalAssignments.proposal, ids)),
      db.select().from(tables.proposalHistory).where(inArray(tables.proposalHistory.proposal, ids)).orderBy(asc(tables.proposalHistory.at))
    ]);
    const ownerMap = new Map(owners.map((owner) => [owner.id, { _id: owner.id, name: owner.name }]));
    const assignmentsMap = new Map();
    const historyMap = new Map();
    assignments.forEach((entry) => {
      const list = assignmentsMap.get(entry.proposal) || [];
      list.push({ reviewer: entry.reviewer, stage: entry.stage, assignedBy: entry.assignedBy, assignedAt: entry.assignedAt });
      assignmentsMap.set(entry.proposal, list);
    });
    history.forEach((entry) => {
      const list = historyMap.get(entry.proposal) || [];
      list.push({ actor: entry.actor, action: entry.action, comment: entry.comment, at: entry.at });
      historyMap.set(entry.proposal, list);
    });
    output.forEach((row) => {
      row.owner = ownerMap.get(row.owner) || row.owner;
      row.assignments = assignmentsMap.get(row._id) || [];
      row.history = historyMap.get(row._id) || [];
    });
  }
  if (resourceName === "projects") {
    const ids = rows.map((row) => row.id);
    const members = await db.select().from(tables.projectMembers).where(inArray(tables.projectMembers.project, ids));
    const map = new Map();
    members.forEach((entry) => {
      const list = map.get(entry.project) || [];
      list.push(entry.user);
      map.set(entry.project, list);
    });
    output.forEach((row) => { row.members = map.get(row._id) || []; });
  }
  if (resourceName === "ethicsApplications") {
    const ids = rows.map((row) => row.id);
    const [assignments, history] = await Promise.all([
      db.select().from(tables.ethicsAssignments).where(inArray(tables.ethicsAssignments.application, ids)),
      db.select().from(tables.ethicsReviewHistory).where(inArray(tables.ethicsReviewHistory.application, ids)).orderBy(asc(tables.ethicsReviewHistory.at))
    ]);
    const assignmentMap = new Map();
    const historyMap = new Map();
    assignments.forEach((entry) => {
      const list = assignmentMap.get(entry.application) || [];
      list.push(entry.reviewer);
      assignmentMap.set(entry.application, list);
    });
    history.forEach((entry) => {
      const list = historyMap.get(entry.application) || [];
      list.push({ reviewer: entry.reviewer, decision: entry.decision, comments: entry.comments, at: entry.at });
      historyMap.set(entry.application, list);
    });
    output.forEach((row) => {
      row.assignedReviewers = assignmentMap.get(row._id) || [];
      row.reviewHistory = historyMap.get(row._id) || [];
    });
  }
  if (resourceName === "grantApplications") {
    const ids = [...new Set(rows.flatMap((row) => [row.applicant, row.opportunity, row.proposal]).filter(Boolean))];
    const [users, opportunities, proposals, history] = await Promise.all([
      rows.some((row) => row.applicant) ? db.select({ id: tables.users.id, name: tables.users.name }).from(tables.users).where(inArray(tables.users.id, [...new Set(rows.map((row) => row.applicant))])) : [],
      rows.some((row) => row.opportunity) ? db.select({ id: tables.fundingOpportunities.id, title: tables.fundingOpportunities.title, fundingSource: tables.fundingOpportunities.fundingSource }).from(tables.fundingOpportunities).where(inArray(tables.fundingOpportunities.id, [...new Set(rows.map((row) => row.opportunity))])) : [],
      rows.some((row) => row.proposal) ? db.select({ id: tables.proposals.id, title: tables.proposals.title, proposalNumber: tables.proposals.proposalNumber }).from(tables.proposals).where(inArray(tables.proposals.id, [...new Set(rows.map((row) => row.proposal).filter(Boolean))])) : [],
      db.select().from(tables.grantApplicationHistory).where(inArray(tables.grantApplicationHistory.application, rows.map((row) => row.id))).orderBy(asc(tables.grantApplicationHistory.at))
    ]);
    const byId = (list) => new Map(list.map((item) => [item.id, { _id: item.id, ...Object.fromEntries(Object.entries(item).filter(([key]) => key !== "id")) }]));
    const userMap = byId(users);
    const opportunityMap = byId(opportunities);
    const proposalMap = byId(proposals);
    const historyMap = new Map();
    history.forEach((entry) => {
      const list = historyMap.get(entry.application) || [];
      list.push({ actor: entry.actor, status: entry.status, comments: entry.comments, at: entry.at });
      historyMap.set(entry.application, list);
    });
    output.forEach((row) => {
      row.applicant = userMap.get(row.applicant) || row.applicant;
      row.opportunity = opportunityMap.get(row.opportunity) || row.opportunity;
      row.proposal = proposalMap.get(row.proposal) || row.proposal;
      row.history = historyMap.get(row._id) || [];
    });
  }
  return output;
}

function searchCondition(table, fields, searchTerm) {
  const pattern = `%${searchTerm.slice(0, 100)}%`;
  const conditions = fields.map((name) => {
    const column = tableField(table, name);
    if (!column) return null;
    return name === "year"
      ? sql`${column}::text ILIKE ${pattern}`
      : ilike(column, pattern);
  }).filter(Boolean);
  return conditions.length ? or(...conditions) : undefined;
}

const safeText = (value, max = 100) => String(value).slice(0, max);

router.get("/users", authorize("super_admin", "directorate_admin"), async (req, res, next) => {
  try {
    const page = parsePage(req.query.page, 1, 100000);
    const limit = parsePage(req.query.limit, 20, 100);
    const filters = [];
    if (req.query.includeInactive !== "true") filters.push(eq(tables.users.isActive, true));
    if (req.query.role) {
      if (!ROLES.includes(req.query.role)) return res.status(400).json({ message: "Invalid user role filter" });
      filters.push(eq(tables.users.role, req.query.role));
    }
    if (req.query.search) filters.push(searchCondition(tables.users, ["name", "email", "department", "role"], safeText(req.query.search)));
    const filter = filters.length ? and(...filters) : undefined;
    const [rows, total] = await Promise.all([
      db.select().from(tables.users).where(filter).orderBy(desc(tables.users.createdAt)).offset((page - 1) * limit).limit(limit),
      countRows(tables.users, filter)
    ]);
    res.json({ items: rows.map(cleanUser), page, limit, total, pages: Math.ceil(total / limit) });
  } catch (error) { next(error); }
});

router.get("/users/:id", authorize("super_admin", "directorate_admin"), async (req, res, next) => {
  try {
    const user = await one(tables.users, eq(tables.users.id, req.params.id));
    if (!user) return res.status(404).json({ message: "User not found" });
    res.json({ item: cleanUser(user) });
  } catch (error) { next(error); }
});

router.post("/users", authorize("super_admin", "directorate_admin"), [
  body("name").trim().isLength({ min: 2, max: 120 }),
  body("email").trim().isEmail().normalizeEmail(),
  body("password").isLength({ min: 8 }),
  body("role").isIn(ROLES),
  validateBody
], async (req, res, next) => {
  try {
    const { name, email, password, role, department, phone } = req.body;
    if (req.user.role !== "super_admin" && ["super_admin", "directorate_admin"].includes(role)) {
      return res.status(403).json({ message: "Only a super administrator can create administrator accounts" });
    }
    const [user] = await db.insert(tables.users).values({
      name, email, password: await bcrypt.hash(password, 12), role, department, phone
    }).returning();
    await log(req, "user.created", "User", user.id);
    res.status(201).json({ item: cleanUser(user) });
  } catch (error) { next(error); }
});

const updateUser = async (req, res, next) => {
  try {
    const allowed = ["name", "role", "department", "phone", "isActive"];
    const updates = Object.fromEntries(Object.entries(req.body).filter(([key]) => allowed.includes(key)));
    if (updates.role && !ROLES.includes(updates.role)) return res.status(400).json({ message: "Invalid role" });
    if (req.user.id === req.params.id && updates.role && updates.role !== req.user.role) return res.status(403).json({ message: "You cannot change your own role" });
    if (req.user.role !== "super_admin" && ["super_admin", "directorate_admin"].includes(updates.role)) {
      return res.status(403).json({ message: "Only a super administrator can assign administrator roles" });
    }
    if (req.user.role !== "super_admin") {
      const target = await one(tables.users, eq(tables.users.id, req.params.id));
      if (target?.role === "super_admin") return res.status(403).json({ message: "Only a super administrator can manage this account" });
    }
    if (updates.isActive === false) updates.authVersion = sql`${tables.users.authVersion} + 1`;
    const [user] = await db.update(tables.users).set({ ...updates, updatedAt: new Date() })
      .where(eq(tables.users.id, req.params.id)).returning();
    if (!user) return res.status(404).json({ message: "User not found" });
    await log(req, "user.updated", "User", user.id);
    res.json({ item: cleanUser(user) });
  } catch (error) { next(error); }
};
router.patch("/users/:id", authorize("super_admin", "directorate_admin"), updateUser);
router.put("/users/:id", authorize("super_admin", "directorate_admin"), updateUser);

router.delete("/users/:id", authorize("super_admin"), async (req, res, next) => {
  try {
    if (req.user.id === req.params.id) return res.status(400).json({ message: "You cannot deactivate your own account" });
    const [user] = await db.update(tables.users)
      .set({ isActive: false, authVersion: sql`${tables.users.authVersion} + 1`, updatedAt: new Date() })
      .where(eq(tables.users.id, req.params.id)).returning();
    if (!user) return res.status(404).json({ message: "User not found" });
    await log(req, "user.deactivated", "User", user.id);
    res.json({ message: "User deactivated" });
  } catch (error) { next(error); }
});

router.get("/dashboard", async (req, res, next) => {
  try {
    const wideProposalRead = isPrivileged(req.user) || ["college_coordinator", "department_coordinator"].includes(req.user.role);
    const proposalFilter = wideProposalRead ? undefined : eq(tables.proposals.owner, req.user.id);
    const ownsProjects = eq(tables.projects.principalInvestigator, req.user.id);
    const memberProjects = inArray(tables.projects.id, db.select({ project: tables.projectMembers.project }).from(tables.projectMembers).where(eq(tables.projectMembers.user, req.user.id)));
    const projectFilter = isPrivileged(req.user) ? undefined : or(ownsProjects, memberProjects);
    const researcherFilter = isPrivileged(req.user) ? undefined : eq(tables.researchers.user, req.user.id);
    const publicationFilter = isPrivileged(req.user) ? undefined : eq(tables.publications.owner, req.user.id);
    const ethicsFilter = isPrivileged(req.user) || req.user.role === "ethics_reviewer" ? undefined : eq(tables.ethicsApplications.owner, req.user.id);
    const canViewFunding = ["super_admin", "directorate_admin", "research_coordinator", "finance_officer", "management"].includes(req.user.role);
    const projectIds = (await db.select({ id: tables.projects.id }).from(tables.projects).where(projectFilter)).map((row) => row.id);
    const now = new Date();
    const [
      userCount, researcherCount, proposalCount, activeProposals, pendingProposals,
      projectCount, activeProjects, publicationCount, unreadNotifications,
      activityRows, proposalStatuses, projectsByStatus, publicationYears, ethicsStatuses,
      fundingRows, spentRows, deadlines, reportRows, proposalRows
    ] = await Promise.all([
      isPrivileged(req.user) ? countRows(tables.users, eq(tables.users.isActive, true)) : Promise.resolve(0),
      countRows(tables.researchers, researcherFilter),
      countRows(tables.proposals, proposalFilter),
      countRows(tables.proposals, and(proposalFilter, inArray(tables.proposals.status, dashboardProposalStatuses.active))),
      countRows(tables.proposals, and(proposalFilter, inArray(tables.proposals.status, dashboardProposalStatuses.pendingApproval))),
      countRows(tables.projects, projectFilter),
      countRows(tables.projects, and(projectFilter, eq(tables.projects.status, "active"))),
      countRows(tables.publications, publicationFilter),
      countRows(tables.notifications, and(eq(tables.notifications.recipient, req.user.id), isNull(tables.notifications.readAt))),
      db.select({ activity: tables.activities, actorName: tables.users.name }).from(tables.activities)
        .leftJoin(tables.users, eq(tables.activities.createdBy, tables.users.id))
        .where(isPrivileged(req.user) ? undefined : eq(tables.activities.createdBy, req.user.id))
        .orderBy(desc(tables.activities.createdAt)).limit(8),
      db.select({ _id: tables.proposals.status, count: count() }).from(tables.proposals).where(proposalFilter).groupBy(tables.proposals.status),
      db.select({ _id: tables.projects.status, count: count() }).from(tables.projects).where(projectFilter).groupBy(tables.projects.status),
      db.select({ _id: tables.publications.year, count: count() }).from(tables.publications).where(publicationFilter).groupBy(tables.publications.year).orderBy(asc(tables.publications.year)),
      db.select({ _id: tables.ethicsApplications.status, count: count() }).from(tables.ethicsApplications).where(ethicsFilter).groupBy(tables.ethicsApplications.status),
      canViewFunding ? db.select({ _id: tables.budgets.fiscalYear, amount: sum(tables.budgets.amount) }).from(tables.budgets).groupBy(tables.budgets.fiscalYear).orderBy(asc(tables.budgets.fiscalYear)) : [],
      canViewFunding ? db.select({ amount: sum(tables.expenditures.amount) }).from(tables.expenditures).where(eq(tables.expenditures.status, "approved")) : [],
      projectIds.length ? db.select({ milestone: tables.milestones, projectTitle: tables.projects.title })
        .from(tables.milestones).leftJoin(tables.projects, eq(tables.milestones.project, tables.projects.id))
        .where(and(inArray(tables.milestones.project, projectIds), gt(tables.milestones.dueDate, now), ne(tables.milestones.status, "completed")))
        .orderBy(asc(tables.milestones.dueDate)).limit(5) : [],
      projectIds.length ? db.select({ report: tables.progressReports, projectTitle: tables.projects.title })
        .from(tables.progressReports).leftJoin(tables.projects, eq(tables.progressReports.project, tables.projects.id))
        .where(inArray(tables.progressReports.project, projectIds)).orderBy(desc(tables.progressReports.createdAt)).limit(4) : [],
      db.select().from(tables.proposals).where(proposalFilter).orderBy(desc(tables.proposals.createdAt)).limit(5)
    ]);
    const funding = fundingRows.map((row) => ({ ...row, amount: Number(row.amount || 0) }));
    const budgetAllocated = funding.reduce((total, row) => total + row.amount, 0);
    const expenditureApproved = Number(spentRows[0]?.amount || 0);
    const activities = activityRows.map(({ activity, actorName }) => ({
      ...itemRecord(activity),
      createdBy: actorName ? { _id: activity.createdBy, name: actorName } : null
    }));
    const recentActivities = activities;
    res.json({
      activeProposals, activeProjects, totalResearchers: researcherCount, totalPublications: publicationCount,
      pendingApprovals: pendingProposals, proposalApprovalSummary: proposalStatuses, complianceStatus: ethicsStatuses,
      publicationsByYear: publicationYears, recentActivities,
      totals: { users: userCount, researchers: researcherCount, proposals: proposalCount, activeProposals, pendingProposals, projects: projectCount, activeProjects, publications: publicationCount, unreadNotifications },
      proposalStatuses, projectsByStatus, publicationYears, ethicsStatuses,
      funding: { visible: canViewFunding, allocated: budgetAllocated, spent: expenditureApproved, remaining: budgetAllocated - expenditureApproved, byYear: funding },
      upcomingDeadlines: deadlines.map(({ milestone, projectTitle }) => ({
        ...itemRecord(milestone), project: projectTitle ? { _id: milestone.project, title: projectTitle } : milestone.project
      })),
      recentReports: reportRows.map(({ report, projectTitle }) => ({
        ...itemRecord(report), project: projectTitle ? { _id: report.project, title: projectTitle } : report.project
      })),
      recentProposals: await hydrate("proposals", proposalRows), recentActivity: recentActivities
    });
  } catch (error) { next(error); }
});

router.get("/notifications", async (req, res, next) => {
  try {
    const items = await db.select().from(tables.notifications).where(eq(tables.notifications.recipient, req.user.id))
      .orderBy(desc(tables.notifications.createdAt)).limit(50);
    res.json({ items: items.map(itemRecord), total: items.length });
  } catch (error) { next(error); }
});
router.patch("/notifications/:id/read", async (req, res, next) => {
  try {
    const [notification] = await db.update(tables.notifications).set({ readAt: new Date(), updatedAt: new Date() })
      .where(and(eq(tables.notifications.id, req.params.id), eq(tables.notifications.recipient, req.user.id))).returning();
    if (!notification) return res.status(404).json({ message: "Notification not found" });
    res.json({ item: itemRecord(notification) });
  } catch (error) { next(error); }
});

const reportRoles = ["super_admin", "directorate_admin", "research_coordinator", "management", "finance_officer"];
const groupedCount = (table, field) => db.select({ _id: field, count: count() }).from(table).groupBy(field);
const generateReportData = async () => {
  const [proposalStatuses, projectsByStatus, publicationYears, budgets, ethicsStatuses, expenditureStatuses, counts] = await Promise.all([
    groupedCount(tables.proposals, tables.proposals.status),
    groupedCount(tables.projects, tables.projects.status),
    groupedCount(tables.publications, tables.publications.year),
    db.select({ allocated: sum(tables.budgets.amount) }).from(tables.budgets),
    groupedCount(tables.ethicsApplications, tables.ethicsApplications.status),
    db.select({ _id: tables.expenditures.status, count: count(), amount: sum(tables.expenditures.amount) }).from(tables.expenditures).groupBy(tables.expenditures.status),
    Promise.all([
      countRows(tables.researchers),
      countRows(tables.projects, eq(tables.projects.status, "active")),
      countRows(tables.projects, eq(tables.projects.status, "completed")),
      countRows(tables.publications)
    ])
  ]);
  return {
    proposalStatuses, projectsByStatus, publicationYears,
    budgetAllocated: Number(budgets[0]?.allocated || 0), ethicsStatuses, expenditureStatuses,
    researcherCount: counts[0], activeProjects: counts[1], completedProjects: counts[2], publicationCount: counts[3]
  };
};

router.get("/reports/summary", authorize(...reportRoles), async (_req, res, next) => {
  try { res.json(await generateReportData()); }
  catch (error) { next(error); }
});

router.get("/reports/export/:format", authorize(...reportRoles), async (req, res, next) => {
  try {
    const report = await generateReportData();
    const sheets = [
      ["Overview", [["Measure", "Value"], ["Researchers", report.researcherCount], ["Active projects", report.activeProjects], ["Completed projects", report.completedProjects], ["Publications", report.publicationCount], ["Total budget allocation", report.budgetAllocated]]],
      ["Proposal status", [["Status", "Count"], ...report.proposalStatuses.map((row) => [row._id, row.count])]],
      ["Project status", [["Status", "Count"], ...report.projectsByStatus.map((row) => [row._id, row.count])]],
      ["Ethics status", [["Status", "Count"], ...report.ethicsStatuses.map((row) => [row._id, row.count])]],
      ["Publications by year", [["Year", "Count"], ...report.publicationYears.map((row) => [row._id || "Not specified", row.count])]],
      ["Expenditure", [["Status", "Count", "Total amount"], ...report.expenditureStatuses.map((row) => [row._id, row.count, row.amount])]]
    ];
    if (req.params.format === "xlsx") {
      const workbook = new ExcelJS.Workbook();
      workbook.creator = "MAU-RIMS";
      workbook.created = new Date();
      for (const [name, rows] of sheets) {
        const worksheet = workbook.addWorksheet(name);
        worksheet.addRows(rows);
        worksheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
        worksheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF10233F" } };
        worksheet.columns = rows[0].map((_, index) => ({ width: Math.min(42, Math.max(16, ...rows.map((row) => String(row[index] ?? "").length + 2))) }));
      }
      const buffer = await workbook.xlsx.writeBuffer();
      res.set({ "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": 'attachment; filename="mau-rims-research-report.xlsx"' });
      return res.send(Buffer.from(buffer));
    }
    if (req.params.format === "pdf") {
      const pdf = new PDFDocument({ margin: 48, size: "A4" });
      const chunks = [];
      const buffer = await new Promise((resolve, reject) => {
        pdf.on("data", (chunk) => chunks.push(chunk));
        pdf.on("end", () => resolve(Buffer.concat(chunks)));
        pdf.on("error", reject);
        pdf.fontSize(20).fillColor("#10233f").text("MAU-RIMS Research Report");
        pdf.moveDown(0.35).fontSize(9).fillColor("#667085").text(`Generated ${new Date().toLocaleString()}`);
        for (const [name, rows] of sheets) {
          pdf.moveDown().fontSize(13).fillColor("#147d54").text(name);
          pdf.moveDown(0.3).fontSize(9).fillColor("#344054");
          for (const row of rows.slice(0, 101)) pdf.text(row.map((cell) => String(cell ?? "—")).join("  |  "));
        }
        pdf.end();
      });
      res.set({ "Content-Type": "application/pdf", "Content-Disposition": 'attachment; filename="mau-rims-research-report.pdf"' });
      return res.send(buffer);
    }
    res.status(400).json({ message: "Export format must be pdf or xlsx" });
  } catch (error) { next(error); }
});

router.get("/workflow/proposals", async (_req, res, next) => {
  try { res.json({ stageRoles: await getProposalStageRoles() }); }
  catch (error) { next(error); }
});
router.put("/workflow/proposals", authorize("super_admin"), [body("stageRoles").isObject(), validateBody], async (req, res, next) => {
  try {
    const stages = Object.keys(defaultProposalStageRoles);
    if (stages.some((stage) => !Array.isArray(req.body.stageRoles[stage])
      || req.body.stageRoles[stage].length === 0
      || req.body.stageRoles[stage].some((role) => !configurableProposalRoles.includes(role)))) {
      return res.status(400).json({ message: "Each proposal stage needs at least one valid coordinator role" });
    }
    const stageRoles = Object.fromEntries(stages.map((stage) => [stage, [...new Set(req.body.stageRoles[stage])]]));
    await db.insert(tables.systemSettings).values({ key: "proposalStageRoles", value: stageRoles, createdBy: req.user.id })
      .onConflictDoUpdate({ target: tables.systemSettings.key, set: { value: stageRoles, createdBy: req.user.id, updatedAt: new Date() } });
    await log(req, "workflow.proposal_stages_updated", "SystemSetting", null);
    res.json({ stageRoles });
  } catch (error) { next(error); }
});

router.get("/researchers/directory", async (req, res, next) => {
  try {
    const pattern = req.query.search ? `%${safeText(req.query.search)}%` : null;
    const filters = [eq(tables.users.isActive, true)];
    const query = db.select({
      profile: tables.researchers,
      userId: tables.users.id,
      name: tables.users.name,
      role: tables.users.role,
      userDepartment: tables.users.department
    }).from(tables.researchers).innerJoin(tables.users, eq(tables.researchers.user, tables.users.id));
    const results = await query.where(pattern ? and(...filters, or(
      ilike(tables.researchers.department, pattern),
      ilike(tables.researchers.campus, pattern),
      sql`${tables.researchers.researchInterests}::text ILIKE ${pattern}`,
      ilike(tables.users.name, pattern),
      ilike(tables.users.email, pattern)
    )) : and(...filters)).orderBy(desc(tables.researchers.createdAt)).limit(100);
    const items = results.map(({ profile, userId, name, role, userDepartment }) => ({
      userId, name, role, department: profile.department || userDepartment || "", campus: profile.campus || "",
      researchInterests: profile.researchInterests || []
    }));
    res.json({ items, total: items.length });
  } catch (error) { next(error); }
});

router.get("/researchers/accounts", authorize("super_admin", "directorate_admin", "research_coordinator"), async (req, res, next) => {
  try {
    const filters = [eq(tables.users.isActive, true), inArray(tables.users.role, ["principal_investigator", "co_researcher"])];
    if (req.query.search) filters.push(searchCondition(tables.users, ["name", "email", "department"], safeText(req.query.search)));
    const items = await db.select({
      id: tables.users.id, name: tables.users.name, email: tables.users.email, role: tables.users.role, department: tables.users.department
    }).from(tables.users).where(and(...filters)).orderBy(asc(tables.users.name)).limit(parsePage(req.query.limit, 100, 100));
    res.json({ items: items.map(cleanUser), total: items.length });
  } catch (error) { next(error); }
});

router.get("/researchers/:id/profile", async (req, res, next) => {
  try {
    const profile = await one(tables.researchers, eq(tables.researchers.id, req.params.id));
    if (!profile) return res.status(404).json({ message: "Researcher profile not found" });
    const [user, projects] = await Promise.all([
      one(tables.users, and(eq(tables.users.id, profile.user), eq(tables.users.isActive, true))),
      db.select().from(tables.projects).where(or(
        eq(tables.projects.principalInvestigator, profile.user),
        inArray(tables.projects.id, db.select({ project: tables.projectMembers.project }).from(tables.projectMembers).where(eq(tables.projectMembers.user, profile.user)))
      )).orderBy(desc(tables.projects.updatedAt))
    ]);
    if (!user) return res.status(404).json({ message: "Researcher profile not found" });
    const projectIds = projects.map((project) => project.id);
    const canViewPrivate = isPrivileged(req.user) || req.user.id === user.id;
    const [publications, collaborations, activityRows, documents] = await Promise.all([
      db.select().from(tables.publications).where(eq(tables.publications.owner, user.id)).orderBy(desc(tables.publications.year), desc(tables.publications.createdAt)).limit(50),
      projectIds.length ? db.select().from(tables.collaborations).where(inArray(tables.collaborations.project, projectIds)).orderBy(desc(tables.collaborations.createdAt)).limit(50) : [],
      db.select().from(tables.activities).where(eq(tables.activities.createdBy, user.id)).orderBy(desc(tables.activities.createdAt)).limit(30),
      db.select({
        id: tables.documents.id, originalName: tables.documents.originalName, category: tables.documents.category, access: tables.documents.access, createdAt: tables.documents.createdAt
      }).from(tables.documents).where(and(eq(tables.documents.owner, user.id), eq(tables.documents.isLatest, true),
        canViewPrivate ? undefined : eq(tables.documents.access, "university"))).orderBy(desc(tables.documents.createdAt)).limit(50)
    ]);
    const publicProfileUser = cleanUser(user);
    if (!canViewPrivate) {
      delete publicProfileUser.email;
      delete publicProfileUser.phone;
    }
    res.json({
      profile: { ...itemRecord(profile), user: publicProfileUser },
      publications: publications.map(itemRecord), projects: await hydrate("projects", projects),
      collaborations: collaborations.map(itemRecord), activities: activityRows.map(itemRecord), documents: documents.map(itemRecord)
    });
  } catch (error) { next(error); }
});

router.get("/projects/:id/members", async (req, res, next) => {
  try {
    const project = await one(tables.projects, eq(tables.projects.id, req.params.id));
    if (!project) return res.status(404).json({ message: "Project not found" });
    const member = project.principalInvestigator === req.user.id || await one(tables.projectMembers, and(
      eq(tables.projectMembers.project, project.id), eq(tables.projectMembers.user, req.user.id)
    ));
    if (!isPrivileged(req.user) && !member) return res.status(403).json({ message: "You cannot access this project team" });
    const members = await db.select({
      id: tables.projectMembers.id, project: tables.projectMembers.project, user: tables.projectMembers.user,
      role: tables.projectMembers.role, addedBy: tables.projectMembers.addedBy, createdAt: tables.projectMembers.createdAt,
      name: tables.users.name, userRole: tables.users.role, department: tables.users.department
    }).from(tables.projectMembers).innerJoin(tables.users, eq(tables.projectMembers.user, tables.users.id))
      .where(eq(tables.projectMembers.project, project.id)).orderBy(asc(tables.projectMembers.createdAt));
    res.json({ items: members.map((entry) => ({
      _id: entry.id, project: entry.project, role: entry.role, addedBy: entry.addedBy, createdAt: entry.createdAt,
      user: { _id: entry.user, name: entry.name, role: entry.userRole, department: entry.department }
    })) });
  } catch (error) { next(error); }
});

router.post("/projects/:id/members", authorize("super_admin", "directorate_admin", "research_coordinator", "principal_investigator"), [
  body("userId").isUUID(),
  body("role").optional().isIn(["co_researcher", "collaborator"]),
  validateBody
], async (req, res, next) => {
  try {
    const project = await one(tables.projects, eq(tables.projects.id, req.params.id));
    if (!project) return res.status(404).json({ message: "Project not found" });
    if (!isPrivileged(req.user) && project.principalInvestigator !== req.user.id) return res.status(403).json({ message: "Only the project PI or an administrator can manage this team" });
    if (project.principalInvestigator === req.body.userId) return res.status(400).json({ message: "The project PI is already a team member" });
    const user = await one(tables.users, and(eq(tables.users.id, req.body.userId), eq(tables.users.isActive, true)));
    if (!user || !["principal_investigator", "co_researcher"].includes(user.role)) return res.status(400).json({ message: "Select an active researcher account" });
    const [member] = await db.insert(tables.projectMembers).values({
      project: project.id, user: user.id, role: req.body.role || "co_researcher", addedBy: req.user.id,
      owner: project.principalInvestigator, createdBy: req.user.id
    }).returning();
    await insertNotification(user.id, `You were added to research project "${project.title}".`, `/projects/${project.id}`);
    await log(req, "project.member_added", "Project", project.id);
    res.status(201).json({ item: { ...itemRecord(member), user: cleanUser(user) } });
  } catch (error) { next(error); }
});

router.delete("/projects/:id/members/:userId", authorize("super_admin", "directorate_admin", "research_coordinator", "principal_investigator"), async (req, res, next) => {
  try {
    const project = await one(tables.projects, eq(tables.projects.id, req.params.id));
    if (!project) return res.status(404).json({ message: "Project not found" });
    if (!isPrivileged(req.user) && project.principalInvestigator !== req.user.id) return res.status(403).json({ message: "Only the project PI or an administrator can manage this team" });
    const [removed] = await db.delete(tables.projectMembers).where(and(
      eq(tables.projectMembers.project, project.id), eq(tables.projectMembers.user, req.params.userId)
    )).returning();
    if (!removed) return res.status(404).json({ message: "Project member not found" });
    await log(req, "project.member_removed", "Project", project.id);
    res.json({ message: "Project member removed" });
  } catch (error) { next(error); }
});

router.post("/proposals/:id/submit", authorize("principal_investigator", "super_admin", "directorate_admin"), async (req, res, next) => {
  try {
    const filters = [eq(tables.proposals.id, req.params.id), inArray(tables.proposals.status, ["draft", "revision_required"])];
    if (!isPrivileged(req.user)) filters.push(eq(tables.proposals.owner, req.user.id));
    const proposal = await one(tables.proposals, and(...filters));
    if (!proposal) return res.status(404).json({ message: "Editable proposal not found" });
    const proposalNumber = proposal.proposalNumber || `MAU-${new Date().getFullYear()}-${randomUUID().slice(0, 8).toUpperCase()}`;
    const [updated] = await db.update(tables.proposals).set({ status: "submitted", proposalNumber, updatedAt: new Date() })
      .where(eq(tables.proposals.id, proposal.id)).returning();
    await db.insert(tables.proposalHistory).values({ proposal: proposal.id, actor: req.user.id, action: "submitted" });
    const reviewers = await db.select({ id: tables.users.id }).from(tables.users).where(and(eq(tables.users.role, "department_coordinator"), eq(tables.users.isActive, true)));
    if (reviewers.length) await db.insert(tables.notifications).values(reviewers.map(({ id }) => ({
      recipient: id, message: `Proposal "${proposal.title}" is awaiting department screening.`, link: `/proposals/${proposal.id}`
    })));
    await log(req, "proposal.submitted", "Proposal", proposal.id);
    res.json({ item: await hydrate("proposals", [updated]).then(([item]) => item) });
  } catch (error) { next(error); }
});

router.post("/proposals/:id/assign", authorize("super_admin", "directorate_admin", "research_coordinator"), [
  body("reviewerIds").isArray({ min: 1, max: 20 }),
  body("reviewerIds.*").isUUID(),
  body("stage").isIn(Object.keys(defaultProposalStageRoles)),
  validateBody
], async (req, res, next) => {
  try {
    const proposal = await one(tables.proposals, eq(tables.proposals.id, req.params.id));
    if (!proposal) return res.status(404).json({ message: "Proposal not found" });
    const reviewerIds = [...new Set(req.body.reviewerIds)];
    const expectedRoles = (await getProposalStageRoles())[req.body.stage] || [];
    const reviewers = await db.select({ id: tables.users.id, name: tables.users.name }).from(tables.users).where(and(
      inArray(tables.users.id, reviewerIds), inArray(tables.users.role, expectedRoles), eq(tables.users.isActive, true)
    ));
    if (reviewers.length !== reviewerIds.length) return res.status(400).json({ message: "Select active coordinator accounts configured for this stage" });
    await db.transaction(async (tx) => {
      await tx.delete(tables.proposalAssignments).where(and(eq(tables.proposalAssignments.proposal, proposal.id), eq(tables.proposalAssignments.stage, req.body.stage)));
      await tx.insert(tables.proposalAssignments).values(reviewers.map((reviewer) => ({
        proposal: proposal.id, reviewer: reviewer.id, stage: req.body.stage, assignedBy: req.user.id
      })));
      await tx.insert(tables.notifications).values(reviewers.map((reviewer) => ({
        recipient: reviewer.id, message: `You were assigned to review proposal "${proposal.title}" at ${req.body.stage.replaceAll("_", " ")}.`, link: `/proposals/${proposal.id}`
      })));
    });
    await log(req, "proposal.reviewers_assigned", "Proposal", proposal.id);
    res.json({ item: await hydrate("proposals", [proposal]).then(([item]) => item) });
  } catch (error) { next(error); }
});

router.post("/proposals/:id/review", authorize("super_admin", "directorate_admin", "research_coordinator", "college_coordinator", "department_coordinator"), [
  body("decision").isIn(["approve", "reject", "revision"]),
  body("comments").optional().trim().isLength({ max: 10000 }),
  body("stage").optional().trim().isLength({ max: 80 }),
  validateBody
], async (req, res, next) => {
  try {
    if (req.body.decision === "reject" && !String(req.body.comments || "").trim()) return res.status(400).json({ message: "A documented reason is required to reject a proposal" });
    const proposal = await one(tables.proposals, eq(tables.proposals.id, req.params.id));
    if (!proposal) return res.status(404).json({ message: "Proposal not found" });
    const roles = await getProposalStageRoles();
    const allowed = [...new Set([...(roles[proposal.status] || []), "super_admin", "directorate_admin"])];
    if (!allowed.includes(req.user.role)) return res.status(403).json({ message: "Your role cannot review this proposal at its current stage" });
    const assignments = await db.select().from(tables.proposalAssignments).where(and(
      eq(tables.proposalAssignments.proposal, proposal.id), eq(tables.proposalAssignments.stage, proposal.status)
    ));
    if (assignments.length && !assignments.some((entry) => entry.reviewer === req.user.id) && !["super_admin", "directorate_admin"].includes(req.user.role)) {
      return res.status(403).json({ message: "This proposal is assigned to another reviewer" });
    }
    const nextStage = { submitted: "department_screening", department_screening: "college_review", college_review: "directorate_review", directorate_review: "approved" };
    const status = req.body.decision === "approve" ? nextStage[proposal.status] : req.body.decision === "reject" ? "rejected" : "revision_required";
    const comment = req.body.comments || "";
    const [updated] = await db.transaction(async (tx) => {
      const [row] = await tx.update(tables.proposals).set({ status, updatedAt: new Date() }).where(eq(tables.proposals.id, proposal.id)).returning();
      await tx.insert(tables.proposalHistory).values({ proposal: proposal.id, actor: req.user.id, action: req.body.decision, comment });
      await tx.insert(tables.reviews).values({ proposal: proposal.id, reviewer: req.user.id, stage: req.body.stage || req.user.role, decision: req.body.decision, comments: comment || "No comment provided", owner: req.user.id, createdBy: req.user.id });
      await tx.insert(tables.notifications).values({ recipient: proposal.owner, message: `Proposal "${proposal.title}" was ${req.body.decision === "revision" ? "returned for revision" : `${req.body.decision}d`}.`, link: `/proposals/${proposal.id}` });
      return [row];
    });
    await log(req, `proposal.${req.body.decision}`, "Proposal", proposal.id);
    res.json({ item: await hydrate("proposals", [updated]).then(([item]) => item) });
  } catch (error) { next(error); }
});

router.post("/grantApplications/:id/submit", authorize("principal_investigator", "co_researcher", "research_coordinator", "directorate_admin", "super_admin"), async (req, res, next) => {
  try {
    const filters = [eq(tables.grantApplications.id, req.params.id), eq(tables.grantApplications.status, "draft")];
    if (!["super_admin", "directorate_admin"].includes(req.user.role)) filters.push(eq(tables.grantApplications.applicant, req.user.id));
    const application = await one(tables.grantApplications, and(...filters));
    if (!application) return res.status(404).json({ message: "Draft grant application not found" });
    const opportunity = await one(tables.fundingOpportunities, eq(tables.fundingOpportunities.id, application.opportunity));
    if (!opportunity || opportunity.status !== "open" || (opportunity.deadline && new Date(opportunity.deadline) < new Date())) {
      return res.status(409).json({ message: "This funding opportunity is no longer accepting applications" });
    }
    if (opportunity.amount && application.requestedAmount > opportunity.amount) return res.status(409).json({ message: "Requested amount exceeds the current opportunity maximum" });
    const [updated] = await db.transaction(async (tx) => {
      const [row] = await tx.update(tables.grantApplications).set({ status: "submitted", submittedAt: new Date(), updatedAt: new Date() })
        .where(eq(tables.grantApplications.id, application.id)).returning();
      await tx.insert(tables.grantApplicationHistory).values({ application: application.id, actor: req.user.id, status: "submitted", comments: "Application submitted" });
      const reviewers = await tx.select({ id: tables.users.id }).from(tables.users).where(and(
        inArray(tables.users.role, ["research_coordinator", "finance_officer", "directorate_admin"]), eq(tables.users.isActive, true)
      ));
      if (reviewers.length) await tx.insert(tables.notifications).values(reviewers.map(({ id }) => ({
        recipient: id, message: `Grant application "${application.title}" is awaiting review.`, link: `/grantApplications/${application.id}`
      })));
      return [row];
    });
    await log(req, "grantApplication.submitted", "GrantApplication", application.id);
    res.json({ item: await hydrate("grantApplications", [updated]).then(([item]) => item) });
  } catch (error) { next(error); }
});

router.post("/grantApplications/:id/review", authorize("super_admin", "directorate_admin", "research_coordinator", "finance_officer"), [
  body("decision").isIn(["under_review", "awarded", "rejected"]),
  body("comments").optional().trim().isLength({ max: 10000 }),
  validateBody
], async (req, res, next) => {
  try {
    if (req.body.decision === "rejected" && !String(req.body.comments || "").trim()) return res.status(400).json({ message: "A documented reason is required to reject a grant application" });
    const application = await one(tables.grantApplications, eq(tables.grantApplications.id, req.params.id));
    if (!application) return res.status(404).json({ message: "Grant application not found" });
    if (!["submitted", "under_review"].includes(application.status)) return res.status(409).json({ message: "This grant application is not awaiting review" });
    const comment = req.body.comments || "";
    const [updated] = await db.transaction(async (tx) => {
      const [row] = await tx.update(tables.grantApplications).set({ status: req.body.decision, updatedAt: new Date() })
        .where(eq(tables.grantApplications.id, application.id)).returning();
      await tx.insert(tables.grantApplicationHistory).values({ application: application.id, actor: req.user.id, status: req.body.decision, comments: comment });
      if (req.body.decision === "awarded") await tx.update(tables.fundingOpportunities).set({ status: "awarded", updatedAt: new Date() }).where(eq(tables.fundingOpportunities.id, application.opportunity));
      await tx.insert(tables.notifications).values({
        recipient: application.applicant, message: `Grant application "${application.title}" was ${req.body.decision.replaceAll("_", " ")}.`, link: `/grantApplications/${application.id}`
      });
      return [row];
    });
    await log(req, `grantApplication.${req.body.decision}`, "GrantApplication", application.id);
    res.json({ item: await hydrate("grantApplications", [updated]).then(([item]) => item) });
  } catch (error) { next(error); }
});

router.post("/ethicsApplications/:id/submit", authorize("principal_investigator", "super_admin", "directorate_admin"), async (req, res, next) => {
  try {
    const filters = [eq(tables.ethicsApplications.id, req.params.id), inArray(tables.ethicsApplications.status, ["draft", "revision_required"])];
    if (!isPrivileged(req.user)) filters.push(eq(tables.ethicsApplications.owner, req.user.id));
    const application = await one(tables.ethicsApplications, and(...filters));
    if (!application) return res.status(404).json({ message: "Editable ethics application not found" });
    const [updated] = await db.update(tables.ethicsApplications).set({ status: "submitted", updatedAt: new Date() })
      .where(eq(tables.ethicsApplications.id, application.id)).returning();
    await log(req, "ethics.submitted", "EthicsApplication", application.id);
    res.json({ item: await hydrate("ethicsApplications", [updated]).then(([item]) => item) });
  } catch (error) { next(error); }
});

router.post("/ethicsApplications/:id/assign", authorize("super_admin", "directorate_admin"), [
  body("reviewerIds").isArray({ min: 1, max: 10 }),
  body("reviewerIds.*").isUUID(),
  validateBody
], async (req, res, next) => {
  try {
    const application = await one(tables.ethicsApplications, eq(tables.ethicsApplications.id, req.params.id));
    if (!application) return res.status(404).json({ message: "Ethics application not found" });
    if (!["submitted", "under_review", "revision_required"].includes(application.status)) return res.status(409).json({ message: "This ethics application is not awaiting review" });
    const reviewerIds = [...new Set(req.body.reviewerIds)];
    const reviewers = await db.select({ id: tables.users.id }).from(tables.users).where(and(
      inArray(tables.users.id, reviewerIds), eq(tables.users.role, "ethics_reviewer"), eq(tables.users.isActive, true)
    ));
    if (reviewers.length !== reviewerIds.length) return res.status(400).json({ message: "Select active ethics reviewer accounts" });
    await db.transaction(async (tx) => {
      await tx.delete(tables.ethicsAssignments).where(eq(tables.ethicsAssignments.application, application.id));
      await tx.insert(tables.ethicsAssignments).values(reviewers.map(({ id }) => ({ application: application.id, reviewer: id })));
      await tx.update(tables.ethicsApplications).set({ status: "under_review", updatedAt: new Date() }).where(eq(tables.ethicsApplications.id, application.id));
      await tx.insert(tables.ethicsReviewHistory).values({ application: application.id, reviewer: req.user.id, decision: "assigned", comments: `Assigned ${reviewers.length} ethics reviewer(s)` });
      await tx.insert(tables.notifications).values(reviewers.map(({ id }) => ({
        recipient: id, message: `You were assigned to review ethics application "${application.title}".`, link: `/ethicsApplications/${application.id}`
      })));
    });
    await log(req, "ethics.reviewers_assigned", "EthicsApplication", application.id);
    const updated = await one(tables.ethicsApplications, eq(tables.ethicsApplications.id, application.id));
    res.json({ item: await hydrate("ethicsApplications", [updated]).then(([item]) => item) });
  } catch (error) { next(error); }
});

router.post("/ethicsApplications/:id/review", authorize("super_admin", "directorate_admin", "ethics_reviewer"), [
  body("decision").isIn(["approve", "reject", "revision"]),
  body("comments").optional().trim().isLength({ max: 10000 }),
  validateBody
], async (req, res, next) => {
  try {
    if (req.body.decision === "reject" && !String(req.body.comments || "").trim()) return res.status(400).json({ message: "A documented reason is required to reject an ethics application" });
    const application = await one(tables.ethicsApplications, eq(tables.ethicsApplications.id, req.params.id));
    if (!application) return res.status(404).json({ message: "Ethics application not found" });
    if (!["submitted", "under_review", "revision_required"].includes(application.status)) return res.status(409).json({ message: "This ethics application is not awaiting review" });
    const assigned = await db.select().from(tables.ethicsAssignments).where(eq(tables.ethicsAssignments.application, application.id));
    if (req.user.role === "ethics_reviewer" && assigned.length && !assigned.some((entry) => entry.reviewer === req.user.id)) {
      return res.status(403).json({ message: "This ethics application is assigned to another reviewer" });
    }
    const nextStatus = { approve: "approved", reject: "rejected", revision: "revision_required" };
    const decision = req.body.decision;
    const certificateNumber = decision === "approve" && !application.certificateNumber
      ? `MAU-ETH-${new Date().getFullYear()}-${randomUUID().slice(0, 8).toUpperCase()}`
      : application.certificateNumber;
    const comment = req.body.comments || "";
    const [updated] = await db.transaction(async (tx) => {
      const [row] = await tx.update(tables.ethicsApplications).set({
        status: nextStatus[decision], comments: comment, decision, certificateNumber, updatedAt: new Date()
      }).where(eq(tables.ethicsApplications.id, application.id)).returning();
      await tx.insert(tables.ethicsReviewHistory).values({ application: application.id, reviewer: req.user.id, decision, comments: comment });
      await tx.insert(tables.notifications).values({
        recipient: application.owner, message: `Ethics application "${application.title}" was ${decision === "revision" ? "returned for revision" : `${decision}d`}.`, link: `/ethicsApplications/${application.id}`
      });
      return [row];
    });
    await log(req, `ethics.${decision}`, "EthicsApplication", application.id);
    res.json({ item: await hydrate("ethicsApplications", [updated]).then(([item]) => item) });
  } catch (error) { next(error); }
});

router.post("/progressReports/:id/review", authorize("super_admin", "directorate_admin", "research_coordinator"), [
  body("feedback").trim().isLength({ min: 1, max: 10000 }),
  body("decision").isIn(["reviewed", "revision_required"]),
  validateBody
], async (req, res, next) => {
  try {
    const report = await one(tables.progressReports, eq(tables.progressReports.id, req.params.id));
    if (!report) return res.status(404).json({ message: "Progress report not found" });
    const [updated] = await db.transaction(async (tx) => {
      const [row] = await tx.update(tables.progressReports).set({ status: req.body.decision, feedback: req.body.feedback, updatedAt: new Date() })
        .where(eq(tables.progressReports.id, report.id)).returning();
      if (req.body.decision === "reviewed") {
        const project = await one(tables.projects, eq(tables.projects.id, report.project));
        if (project) await tx.update(tables.projects).set({
          progress: report.progress,
          status: report.progress === 100 ? "completed" : project.status === "planned" ? "active" : project.status,
          updatedAt: new Date()
        }).where(eq(tables.projects.id, project.id));
      }
      if (report.owner) await tx.insert(tables.notifications).values({
        recipient: report.owner, message: `Progress report "${report.title}" was ${req.body.decision.replaceAll("_", " ")}.`, link: `/progressReports/${report.id}`
      });
      return [row];
    });
    await log(req, `progressReport.${req.body.decision}`, "ProgressReport", report.id);
    res.json({ item: itemRecord(updated) });
  } catch (error) { next(error); }
});

router.post("/expenditures/:id/review", authorize("super_admin", "directorate_admin"), [
  body("decision").isIn(["approved", "rejected"]),
  body("comment").optional().trim().isLength({ max: 10000 }),
  validateBody
], async (req, res, next) => {
  try {
    const expenditure = await one(tables.expenditures, eq(tables.expenditures.id, req.params.id));
    if (!expenditure) return res.status(404).json({ message: "Expenditure not found" });
    if (expenditure.status !== "pending") return res.status(409).json({ message: "This expenditure has already been reviewed" });
    const [updated] = await db.update(tables.expenditures).set({
      status: req.body.decision, reviewedBy: req.user.id, reviewedAt: new Date(), reviewComment: req.body.comment || "", updatedAt: new Date()
    }).where(eq(tables.expenditures.id, expenditure.id)).returning();
    const recipient = expenditure.owner || expenditure.createdBy;
    if (recipient) await insertNotification(recipient, `Expenditure "${expenditure.title}" was ${req.body.decision}.`, `/expenditures/${expenditure.id}`);
    await log(req, `expenditure.${req.body.decision}`, "Expenditure", expenditure.id);
    res.json({ item: itemRecord(updated) });
  } catch (error) { next(error); }
});

router.post("/:resource", async (req, res, next) => {
  const resource = RESOURCES[req.params.resource];
  if (!resource) return res.status(404).json({ message: "Unknown resource" });
  if (!resource.write.includes(req.user.role)) return res.status(403).json({ message: "Insufficient permissions" });
  try {
    const name = req.params.resource;
    if (name === "systemSettings" && req.body.key === "proposalStageRoles") return res.status(400).json({ message: "Configure proposal reviewer roles through the workflow settings endpoint" });
    const table = resource.table;
    const allowedFields = new Set(Object.keys(table).filter((key) => key !== "id" && key !== "_" && table[key] && typeof table[key] === "object" && "name" in table[key]));
    const data = Object.fromEntries(Object.entries(req.body).filter(([key]) => allowedFields.has(key)));
    data.createdBy = req.user.id;
    if (resource.ownerField && (!isPrivileged(req.user) || !data[resource.ownerField])) data[resource.ownerField] = req.user.id;
    if (name === "researchers" && !isPrivileged(req.user)) data.user = req.user.id;
    if (name === "campuses") {
      if (data.code) data.code = String(data.code).trim().toUpperCase();
      if (data.contactEmail) data.contactEmail = String(data.contactEmail).trim().toLowerCase();
    }
    if (name === "proposals") {
      data.status = "draft";
      delete data.proposalNumber;
    }
    if (name === "ethicsApplications") {
      data.status = "draft";
      delete data.decision; delete data.comments; delete data.certificateNumber;
    }
    if (name === "grantApplications") {
      data.status = "draft";
      delete data.history; delete data.submittedAt;
      const opportunity = await one(tables.fundingOpportunities, eq(tables.fundingOpportunities.id, data.opportunity));
      if (!opportunity) return res.status(400).json({ message: "Select a valid funding opportunity" });
      if (opportunity.amount && Number(data.requestedAmount) > opportunity.amount) return res.status(400).json({ message: "Requested amount exceeds the opportunity maximum" });
      if (data.proposal && !isPrivileged(req.user) && !await one(tables.proposals, and(eq(tables.proposals.id, data.proposal), eq(tables.proposals.owner, req.user.id)))) {
        return res.status(403).json({ message: "You can only attach a proposal you own" });
      }
    }
    if (name === "projects") {
      if (!isPrivileged(req.user)) data.principalInvestigator = req.user.id;
      if (!data.proposal) return res.status(400).json({ message: "Create projects from an approved proposal" });
      const filters = [eq(tables.proposals.id, data.proposal), eq(tables.proposals.status, "approved")];
      if (!isPrivileged(req.user)) filters.push(eq(tables.proposals.owner, req.user.id));
      const approvedProposal = await one(tables.proposals, and(...filters));
      if (!approvedProposal) return res.status(400).json({ message: "An approved proposal you can access is required" });
      data.projectNumber = `MAU-PRJ-${new Date().getFullYear()}-${randomUUID().slice(0, 8).toUpperCase()}`;
      data.approvedBudget ??= approvedProposal.requestedBudget;
      data.status = "active";
    }
    if (["progressReports", "milestones", "budgets", "expenditures"].includes(name)) {
      if (!data.project) return res.status(400).json({ message: "A valid project ID is required" });
      const project = await one(tables.projects, eq(tables.projects.id, data.project));
      if (!project) return res.status(404).json({ message: "Project not found" });
      const isMember = project.principalInvestigator === req.user.id || await one(tables.projectMembers, and(eq(tables.projectMembers.project, project.id), eq(tables.projectMembers.user, req.user.id)));
      const financeAccess = ["budgets", "expenditures"].includes(name) && req.user.role === "finance_officer";
      if (!isPrivileged(req.user) && !isMember && !financeAccess) return res.status(403).json({ message: "You cannot add records to this project" });
    }
    if (name === "announcements" && data.status === "published") data.publishedAt ||= new Date();
    if (name === "progressReports") { data.status = "submitted"; delete data.feedback; }
    if (name === "expenditures") { data.status = "pending"; delete data.reviewedBy; delete data.reviewedAt; delete data.reviewComment; }
    if (name === "notifications" && !isPrivileged(req.user)) data.recipient = req.user.id;
    const [created] = await db.insert(table).values(data).returning();
    await log(req, `${name}.created`, name, created.id);
    res.status(201).json({ item: (await hydrate(name, [created]))[0] });
  } catch (error) { next(error); }
});

router.get("/:resource", async (req, res, next) => {
  const resource = RESOURCES[req.params.resource];
  if (!resource) return res.status(404).json({ message: "Unknown resource" });
  if (!resource.read.includes(req.user.role)) return res.status(403).json({ message: "Insufficient permissions" });
  try {
    const name = req.params.resource;
    const { table } = resource;
    const filters = [];
    if (name === "announcements" && !resource.write.includes(req.user.role)) filters.push(eq(table.status, "published"));
    if (resource.memberField === "projectMembers" && !isPrivileged(req.user)) {
      filters.push(or(
        eq(table.principalInvestigator, req.user.id),
        inArray(table.id, db.select({ project: tables.projectMembers.project }).from(tables.projectMembers).where(eq(tables.projectMembers.user, req.user.id)))
      ));
    } else if (resource.ownerField && name !== "researchers" && !isPrivileged(req.user)
      && !(resource.reviewerWideRead && ["college_coordinator", "department_coordinator"].includes(req.user.role))
      && !(resource.ethicsReviewerWideRead && req.user.role === "ethics_reviewer")) {
      filters.push(eq(table[resource.ownerField], req.user.id));
    }
    if (req.query.status && table.status) filters.push(eq(table.status, safeText(req.query.status, 80)));
    if (req.query.search && resource.search.length) filters.push(searchCondition(table, resource.search, String(req.query.search)));
    const filter = filters.length ? and(...filters) : undefined;
    const page = parsePage(req.query.page, 1, 100000);
    const limit = parsePage(req.query.limit, 20, 100);
    const sortName = String(req.query.sort || "createdAt");
    const sortColumn = tableField(table, sortName) || table.createdAt || table.id;
    const orderBy = req.query.order === "asc" ? asc(sortColumn) : desc(sortColumn);
    const [rows, total] = await Promise.all([
      db.select().from(table).where(filter).orderBy(orderBy).offset((page - 1) * limit).limit(limit),
      countRows(table, filter)
    ]);
    res.json({ items: await hydrate(name, rows), page, limit, total, pages: Math.ceil(total / limit) });
  } catch (error) { next(error); }
});

router.get("/:resource/:id", async (req, res, next) => {
  const resource = RESOURCES[req.params.resource];
  if (!resource) return res.status(404).json({ message: "Unknown resource" });
  if (!resource.read.includes(req.user.role)) return res.status(403).json({ message: "Insufficient permissions" });
  try {
    const row = await one(resource.table, eq(resource.table.id, req.params.id));
    if (!row || !await canAccessResource(resource, req.user, row)) return res.status(404).json({ message: "Record not found" });
    res.json({ item: (await hydrate(req.params.resource, [row]))[0] });
  } catch (error) { next(error); }
});

router.put("/:resource/:id", async (req, res, next) => {
  const resource = RESOURCES[req.params.resource];
  if (!resource) return res.status(404).json({ message: "Unknown resource" });
  if (!resource.write.includes(req.user.role)) return res.status(403).json({ message: "Insufficient permissions" });
  try {
    const name = req.params.resource;
    const table = resource.table;
    const existing = await one(table, eq(table.id, req.params.id));
    if (!existing || !await canAccessResource(resource, req.user, existing)) return res.status(404).json({ message: "Record not found" });
    if (name === "proposals" && existing.status !== "draft" && !isPrivileged(req.user)) return res.status(409).json({ message: "Only draft proposals can be edited by researchers" });
    if (name === "systemSettings" && existing.key === "proposalStageRoles") return res.status(400).json({ message: "Configure proposal reviewer roles through the workflow settings endpoint" });
    if (name === "grantApplications") {
      if (existing.status !== "draft") return res.status(409).json({ message: "Submitted grant applications cannot be edited" });
      const opportunityId = req.body.opportunity || existing.opportunity;
      const requestedAmount = Number(req.body.requestedAmount ?? existing.requestedAmount);
      const opportunity = await one(tables.fundingOpportunities, eq(tables.fundingOpportunities.id, opportunityId));
      if (!opportunity) return res.status(400).json({ message: "Select a valid funding opportunity" });
      if (opportunity.amount && requestedAmount > opportunity.amount) return res.status(400).json({ message: "Requested amount exceeds the opportunity maximum" });
      const proposalId = req.body.proposal || existing.proposal;
      if (proposalId && !isPrivileged(req.user) && !await one(tables.proposals, and(eq(tables.proposals.id, proposalId), eq(tables.proposals.owner, req.user.id)))) {
        return res.status(403).json({ message: "You can only attach a proposal you own" });
      }
    }
    const mutableFields = new Set(Object.keys(table).filter((key) => key !== "id" && key !== "_" && table[key] && typeof table[key] === "object" && "name" in table[key]));
    const protectedFields = new Set(["id", "createdAt", "updatedAt", "createdBy", "owner"]);
    if (resource.ownerField) protectedFields.add(resource.ownerField);
    if (["proposals", "ethicsApplications", "progressReports", "expenditures", "grantApplications", "projects"].includes(name)) protectedFields.add("status");
    if (name === "proposals") protectedFields.add("proposalNumber");
    if (name === "projects") { protectedFields.add("proposal"); protectedFields.add("principalInvestigator"); }
    if (name === "grantApplications") protectedFields.add("submittedAt");
    if (name === "ethicsApplications") { protectedFields.add("decision"); protectedFields.add("comments"); protectedFields.add("certificateNumber"); }
    if (name === "progressReports") protectedFields.add("feedback");
    if (name === "expenditures") { protectedFields.add("reviewedBy"); protectedFields.add("reviewedAt"); protectedFields.add("reviewComment"); }
    const updates = Object.fromEntries(Object.entries(req.body).filter(([key]) => mutableFields.has(key) && !protectedFields.has(key)));
    if (name === "campuses") {
      if (updates.code) updates.code = String(updates.code).trim().toUpperCase();
      if (updates.contactEmail) updates.contactEmail = String(updates.contactEmail).trim().toLowerCase();
    }
    if (name === "announcements" && existing.status === "published" && !existing.publishedAt) updates.publishedAt = new Date();
    const [updated] = await db.update(table).set({ ...updates, updatedAt: new Date() }).where(eq(table.id, existing.id)).returning();
    await log(req, `${name}.updated`, name, existing.id);
    res.json({ item: (await hydrate(name, [updated]))[0] });
  } catch (error) { next(error); }
});

router.delete("/:resource/:id", async (req, res, next) => {
  const resource = RESOURCES[req.params.resource];
  if (!resource) return res.status(404).json({ message: "Unknown resource" });
  const deletable = ["super_admin", "directorate_admin", "research_coordinator", "principal_investigator"];
  if (!deletable.includes(req.user.role) || !resource.write.includes(req.user.role)) return res.status(403).json({ message: "Insufficient permissions" });
  try {
    const item = await one(resource.table, eq(resource.table.id, req.params.id));
    if (!item || !await canAccessResource(resource, req.user, item)) return res.status(404).json({ message: "Record not found" });
    if (req.params.resource === "systemSettings" && item.key === "proposalStageRoles") return res.status(400).json({ message: "Configure proposal reviewer roles through the workflow settings endpoint" });
    await db.delete(resource.table).where(eq(resource.table.id, item.id));
    await log(req, `${req.params.resource}.deleted`, req.params.resource, item.id);
    res.json({ message: "Record deleted" });
  } catch (error) { next(error); }
});

export { dashboardProposalStatuses };
export default router;
