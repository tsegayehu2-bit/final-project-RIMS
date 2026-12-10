import { Router } from "express";
import { and, eq, sql, sum } from "drizzle-orm";
import { body, validationResult } from "express-validator";
import { db } from "../db/index.js";
import * as tables from "../db/schema.js";
import { authenticate, authorize } from "../middleware/auth.js";

const router = Router();
router.use(authenticate);

const validate = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ message: "Invalid input", errors: errors.array() });
  next();
};

const isAmount = (value) => typeof value === "string"
  ? /^\d+(?:\.\d{1,2})?$/.test(value)
  : typeof value === "number" && Number.isFinite(value) && value >= 0;
const amountText = (value) => typeof value === "string" ? value : value.toFixed(2);

async function projectForUser(projectId, user) {
  const [project] = await db.select().from(tables.projects).where(eq(tables.projects.id, projectId)).limit(1);
  if (!project) return { project: null, allowed: false };
  const privileged = ["super_admin", "directorate_admin", "research_coordinator", "finance_officer", "management"].includes(user.role);
  if (privileged || project.principalInvestigator === user.id) return { project, allowed: true };
  const [member] = await db.select({ id: tables.projectMembers.id }).from(tables.projectMembers)
    .where(and(eq(tables.projectMembers.project, projectId), eq(tables.projectMembers.user, user.id))).limit(1);
  return { project, allowed: Boolean(member) };
}

async function audit(tx, req, action, targetType, targetId, details) {
  await tx.insert(tables.auditLogs).values({
    actor: req.user.id,
    action,
    targetType,
    targetId,
    ip: req.ip,
    details: details ? JSON.stringify(details) : null
  });
  await tx.insert(tables.activities).values({
    createdBy: req.user.id,
    action,
    targetType,
    targetId
  });
  await tx.insert(tables.approvalRecords).values({
    actor: req.user.id,
    targetType,
    targetId,
    decision: "approved",
    stage: action,
    comment: details?.comment || null
  }).onConflictDoNothing();
}

router.get("/projects/:projectId/summary", async (req, res, next) => {
  try {
    const access = await projectForUser(req.params.projectId, req.user);
    if (!access.project) return res.status(404).json({ message: "Project not found" });
    if (!access.allowed) return res.status(403).json({ message: "You cannot access this project" });
    const [installments, withdrawals, settlements, payments, transactions, expenditures, finalReport] = await Promise.all([
      db.select().from(tables.budgetInstallments).where(eq(tables.budgetInstallments.project, req.params.projectId)),
      db.select().from(tables.withdrawalRequests).where(eq(tables.withdrawalRequests.project, req.params.projectId)),
      db.select().from(tables.advanceSettlements).where(eq(tables.advanceSettlements.project, req.params.projectId)),
      db.select().from(tables.paymentRequests).where(eq(tables.paymentRequests.project, req.params.projectId)),
      db.select({ amount: tables.paymentTransactions.amount }).from(tables.paymentTransactions)
        .innerJoin(tables.paymentRequests, eq(tables.paymentTransactions.paymentRequest, tables.paymentRequests.id))
        .where(eq(tables.paymentRequests.project, req.params.projectId)),
      db.select({ amount: tables.expenditures.amount }).from(tables.expenditures)
        .where(and(eq(tables.expenditures.project, req.params.projectId), eq(tables.expenditures.status, "approved"))),
      db.select().from(tables.finalReports).where(eq(tables.finalReports.project, req.params.projectId)).limit(1)
    ]);
    const released = installments.reduce((total, row) => total + Number(row.releasedAmount || 0), 0);
    const recorded = transactions.reduce((total, row) => total + Number(row.amount || 0), 0);
    const spent = expenditures.reduce((total, row) => total + Number(row.amount || 0), 0);
    res.json({
      project: access.project,
      approvedBudget: Number(access.project.approvedBudget || 0),
      released,
      recordedPayments: recorded,
      approvedExpenditure: spent,
      remainingBalance: Number(access.project.approvedBudget || 0) - spent,
      installments,
      withdrawals,
      settlements,
      payments,
      finalReport: finalReport[0] || null
    });
  } catch (error) { next(error); }
});

router.post("/projects/:projectId/installments", authorize("super_admin", "directorate_admin", "finance_officer"), [
  body("installmentNumber").isInt({ min: 1 }),
  body("amount").custom(isAmount),
  body("dueDate").optional({ nullable: true }).isISO8601(),
  validate
], async (req, res, next) => {
  try {
    const access = await projectForUser(req.params.projectId, req.user);
    if (!access.project) return res.status(404).json({ message: "Project not found" });
    await db.transaction(async (tx) => {
      const [row] = await tx.insert(tables.budgetInstallments).values({
        project: req.params.projectId,
        budget: req.body.budgetId || null,
        installmentNumber: req.body.installmentNumber,
        amount: amountText(req.body.amount),
        dueDate: req.body.dueDate || null,
        releasedAmount: "0",
        status: "planned",
        createdBy: req.user.id
      }).returning();
      await audit(tx, req, "budget.installment_created", "BudgetInstallment", row.id, { comment: req.body.title || null });
      res.status(201).json({ item: row });
    });
  } catch (error) { next(error); }
});

router.post("/projects/:projectId/withdrawals", [
  body("amount").custom(isAmount),
  body("purpose").trim().isLength({ min: 3, max: 5000 }),
  validate
], async (req, res, next) => {
  try {
    const access = await projectForUser(req.params.projectId, req.user);
    if (!access.allowed) return res.status(access.project ? 403 : 404).json({ message: access.project ? "You cannot request funds for this project" : "Project not found" });
    const [row] = await db.insert(tables.withdrawalRequests).values({
      project: req.params.projectId,
      installment: req.body.installmentId || null,
      amount: amountText(req.body.amount),
      purpose: req.body.purpose,
      status: "submitted",
      owner: req.user.id,
      createdBy: req.user.id
    }).returning();
    await db.insert(tables.approvalRecords).values({ owner: req.user.id, createdBy: req.user.id, targetType: "WithdrawalRequest", targetId: row.id, decision: "approved", stage: "submitted", actor: req.user.id });
    await db.insert(tables.auditLogs).values({ actor: req.user.id, action: "budget.withdrawal_submitted", targetType: "WithdrawalRequest", targetId: row.id, ip: req.ip });
    await db.insert(tables.notifications).values({ recipient: req.user.id, message: "Your withdrawal request was submitted.", link: `/withdrawals/${row.id}` });
    res.status(201).json({ item: row });
  } catch (error) { next(error); }
});

router.post("/projects/:projectId/settlements", [
  body("settlementDate").isISO8601(),
  body("previousAdvance").optional().custom(isAmount),
  body("usedAmount").optional().custom(isAmount),
  body("remainingAmount").optional().custom(isAmount),
  body("returnedAmount").optional().custom(isAmount),
  validate
], async (req, res, next) => {
  try {
    const access = await projectForUser(req.params.projectId, req.user);
    if (!access.allowed) return res.status(access.project ? 403 : 404).json({ message: access.project ? "You cannot submit a settlement" : "Project not found" });
    const [row] = await db.insert(tables.advanceSettlements).values({
      project: req.params.projectId,
      installment: req.body.installmentId || null,
      settlementDate: req.body.settlementDate,
      previousAdvance: amountText(req.body.previousAdvance ?? "0"),
      usedAmount: amountText(req.body.usedAmount ?? "0"),
      remainingAmount: amountText(req.body.remainingAmount ?? "0"),
      returnedAmount: amountText(req.body.returnedAmount ?? "0"),
      status: "submitted",
      owner: req.user.id,
      createdBy: req.user.id
    }).returning();
    await db.insert(tables.auditLogs).values({ actor: req.user.id, action: "budget.settlement_submitted", targetType: "AdvanceSettlement", targetId: row.id, ip: req.ip });
    res.status(201).json({ item: row });
  } catch (error) { next(error); }
});

router.post("/projects/:projectId/payment-requests", [
  body("amount").custom(isAmount),
  body("withdrawalId").optional().isUUID(),
  validate
], async (req, res, next) => {
  try {
    const access = await projectForUser(req.params.projectId, req.user);
    if (!access.allowed) return res.status(access.project ? 403 : 404).json({ message: access.project ? "You cannot submit a payment request" : "Project not found" });
    const [row] = await db.insert(tables.paymentRequests).values({
      project: req.params.projectId,
      withdrawal: req.body.withdrawalId || null,
      amount: amountText(req.body.amount),
      status: "submitted",
      supportingDocument: req.body.supportingDocumentId || null,
      owner: req.user.id,
      createdBy: req.user.id
    }).returning();
    await db.insert(tables.auditLogs).values({ actor: req.user.id, action: "finance.payment_request_submitted", targetType: "PaymentRequest", targetId: row.id, ip: req.ip });
    res.status(201).json({ item: row });
  } catch (error) { next(error); }
});

router.post("/payment-requests/:id/record-transaction", authorize("finance_officer", "super_admin", "directorate_admin"), [
  body("amount").custom(isAmount),
  body("paymentDate").isISO8601(),
  body("paymentMethod").trim().isLength({ min: 2, max: 100 }),
  body("transactionReference").optional({ nullable: true }).isLength({ max: 200 }),
  validate
], async (req, res, next) => {
  try {
    await db.transaction(async (tx) => {
      const [request] = await tx.select().from(tables.paymentRequests).where(eq(tables.paymentRequests.id, req.params.id)).limit(1);
      if (!request) {
        res.status(404).json({ message: "Payment request not found" });
        return;
      }
      if (!["approved", "verified", "recorded"].includes(request.status)) {
        res.status(409).json({ message: "The payment request must be approved before an external transaction is recorded" });
        return;
      }
      const [transaction] = await tx.insert(tables.paymentTransactions).values({
        paymentRequest: request.id,
        amount: amountText(req.body.amount),
        paymentDate: req.body.paymentDate,
        paymentMethod: req.body.paymentMethod,
        transactionReference: req.body.transactionReference || null,
        receiptDocument: req.body.receiptDocumentId || null,
        recordedBy: req.user.id,
        createdBy: req.user.id
      }).returning();
      await tx.update(tables.paymentRequests).set({ status: "recorded", updatedAt: new Date() }).where(eq(tables.paymentRequests.id, request.id));
      await audit(tx, req, "finance.external_payment_recorded", "PaymentTransaction", transaction.id, { comment: "Externally processed transaction recorded; no transfer was initiated." });
    });
    res.status(201).json({ message: "External payment transaction recorded" });
  } catch (error) { next(error); }
});

async function decideRequest(req, res, next, table, tableName, approvalRoles, onApprove) {
  try {
    if (!approvalRoles.includes(req.user.role)) return res.status(403).json({ message: "You are not authorized to decide this request" });
    if (!["approved", "rejected", "revision_required"].includes(req.body.decision)) return res.status(400).json({ message: "Invalid decision" });
    await db.transaction(async (tx) => {
      const [request] = await tx.select().from(table).where(eq(table.id, req.params.id)).limit(1);
      if (!request) {
        res.status(404).json({ message: `${tableName} not found` });
        return;
      }
      const status = req.body.decision;
      const update = { status, reviewedBy: req.user.id, reviewedAt: new Date(), reviewComment: req.body.comment || null, updatedAt: new Date() };
      if (tableName === "withdrawal" && status === "approved") update.status = "approved";
      const [updated] = await tx.update(table).set(update).where(eq(table.id, request.id)).returning();
      await tx.insert(tables.approvalRecords).values({
        owner: req.user.id,
        createdBy: req.user.id,
        actor: req.user.id,
        targetType: tableName,
        targetId: request.id,
        decision: status,
        stage: req.body.stage || null,
        comment: req.body.comment || null
      });
      await tx.insert(tables.auditLogs).values({
        actor: req.user.id,
        action: `${tableName.toLowerCase()}.${status}`,
        targetType: tableName,
        targetId: request.id,
        ip: req.ip,
        details: req.body.comment || null
      });
      if (onApprove && status === "approved") await onApprove(tx, request);
      res.json({ item: updated });
    });
  } catch (error) { next(error); }
}

router.post("/withdrawals/:id/decision", (req, res, next) => decideRequest(req, res, next, tables.withdrawalRequests, "WithdrawalRequest", ["super_admin", "directorate_admin", "finance_officer"]));
router.post("/settlements/:id/decision", (req, res, next) => decideRequest(req, res, next, tables.advanceSettlements, "AdvanceSettlement", ["super_admin", "directorate_admin", "finance_officer"]));

router.post("/projects/:projectId/extension", [
  body("requestedEndDate").isISO8601(),
  body("reason").trim().isLength({ min: 3, max: 5000 }),
  validate
], async (req, res, next) => {
  try {
    const access = await projectForUser(req.params.projectId, req.user);
    if (!access.allowed) return res.status(access.project ? 403 : 404).json({ message: access.project ? "You cannot request an extension" : "Project not found" });
    const [row] = await db.insert(tables.extensionRequests).values({
      project: req.params.projectId,
      requestedEndDate: req.body.requestedEndDate,
      reason: req.body.reason,
      supportingDocument: req.body.supportingDocumentId || null,
      status: "submitted",
      owner: req.user.id,
      createdBy: req.user.id
    }).returning();
    await db.insert(tables.auditLogs).values({ actor: req.user.id, action: "project.extension_submitted", targetType: "ExtensionRequest", targetId: row.id, ip: req.ip });
    res.status(201).json({ item: row });
  } catch (error) { next(error); }
});
router.post("/extensions/:id/decision", (req, res, next) => decideRequest(req, res, next, tables.extensionRequests, "ExtensionRequest", ["super_admin", "directorate_admin", "research_coordinator"], async (tx, request) => {
  await tx.update(tables.projects).set({ status: "extended", endDate: request.requestedEndDate, updatedAt: new Date() }).where(eq(tables.projects.id, request.project));
}));

router.post("/projects/:projectId/transfer", [
  body("proposedPi").isUUID(),
  body("reason").trim().isLength({ min: 3, max: 5000 }),
  validate
], async (req, res, next) => {
  try {
    const access = await projectForUser(req.params.projectId, req.user);
    if (!access.project) return res.status(404).json({ message: "Project not found" });
    if (access.project.principalInvestigator !== req.user.id && !["super_admin", "directorate_admin", "research_coordinator"].includes(req.user.role)) {
      return res.status(403).json({ message: "Only the current PI or an authorized administrator can request transfer" });
    }
    const [row] = await db.insert(tables.transferRequests).values({
      project: req.params.projectId,
      currentPi: access.project.principalInvestigator,
      proposedPi: req.body.proposedPi,
      reason: req.body.reason,
      supportingDocument: req.body.supportingDocumentId || null,
      status: "submitted",
      owner: req.user.id,
      createdBy: req.user.id
    }).returning();
    await db.insert(tables.auditLogs).values({ actor: req.user.id, action: "project.transfer_submitted", targetType: "TransferRequest", targetId: row.id, ip: req.ip });
    res.status(201).json({ item: row });
  } catch (error) { next(error); }
});
router.post("/transfers/:id/decision", (req, res, next) => decideRequest(req, res, next, tables.transferRequests, "TransferRequest", ["super_admin", "directorate_admin", "research_coordinator"], async (tx, request) => {
  await tx.update(tables.projects).set({ principalInvestigator: request.proposedPi, status: "transferred", updatedAt: new Date() }).where(eq(tables.projects.id, request.project));
}));

router.post("/projects/:projectId/suspension", [
  body("reason").trim().isLength({ min: 3, max: 5000 }),
  body("effectiveDate").optional({ nullable: true }).isISO8601(),
  validate
], async (req, res, next) => {
  try {
    const access = await projectForUser(req.params.projectId, req.user);
    if (!access.allowed) return res.status(access.project ? 403 : 404).json({ message: access.project ? "You cannot request suspension" : "Project not found" });
    const [row] = await db.insert(tables.suspensionRequests).values({
      project: req.params.projectId,
      reason: req.body.reason,
      effectiveDate: req.body.effectiveDate || null,
      status: "submitted",
      owner: req.user.id,
      createdBy: req.user.id
    }).returning();
    res.status(201).json({ item: row });
  } catch (error) { next(error); }
});
router.post("/suspensions/:id/decision", (req, res, next) => decideRequest(req, res, next, tables.suspensionRequests, "SuspensionRequest", ["super_admin", "directorate_admin", "research_coordinator"], async (tx, request) => {
  await tx.update(tables.projects).set({ status: "suspended", updatedAt: new Date() }).where(eq(tables.projects.id, request.project));
}));

router.post("/projects/:projectId/termination", [
  body("reason").trim().isLength({ min: 3, max: 5000 }),
  body("effectiveDate").optional({ nullable: true }).isISO8601(),
  validate
], async (req, res, next) => {
  try {
    const access = await projectForUser(req.params.projectId, req.user);
    if (!access.allowed) return res.status(access.project ? 403 : 404).json({ message: access.project ? "You cannot request termination" : "Project not found" });
    const [row] = await db.insert(tables.terminationRequests).values({
      project: req.params.projectId,
      reason: req.body.reason,
      effectiveDate: req.body.effectiveDate || null,
      financialImplications: req.body.financialImplications || null,
      status: "submitted",
      owner: req.user.id,
      createdBy: req.user.id
    }).returning();
    res.status(201).json({ item: row });
  } catch (error) { next(error); }
});
router.post("/terminations/:id/decision", (req, res, next) => decideRequest(req, res, next, tables.terminationRequests, "TerminationRequest", ["super_admin", "directorate_admin", "research_coordinator"], async (tx, request) => {
  await tx.update(tables.projects).set({ status: "terminated", updatedAt: new Date() }).where(eq(tables.projects.id, request.project));
}));

export default router;
