import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid
} from "drizzle-orm/pg-core";

const id = () => uuid("id").defaultRandom().primaryKey();
const timestamps = () => ({
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
});
const common = () => ({
  title: text("title"),
  description: text("description"),
  owner: uuid("owner_id").references(() => users.id, { onDelete: "set null" }),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  ...timestamps()
});

export const users = pgTable("users", {
  id: id(),
  name: text("name").notNull(),
  email: text("email").notNull(),
  password: text("password").notNull(),
  role: text("role").notNull().default("principal_investigator"),
  department: text("department"),
  phone: text("phone"),
  isActive: boolean("is_active").notNull().default(true),
  authVersion: integer("auth_version").notNull().default(0),
  ...timestamps()
}, (table) => [
  uniqueIndex("users_email_unique").on(table.email),
  index("users_role_active_idx").on(table.role, table.isActive),
  check("users_role_check", sql`${table.role} IN ('super_admin', 'directorate_admin', 'research_coordinator', 'college_coordinator', 'department_coordinator', 'principal_investigator', 'co_researcher', 'ethics_reviewer', 'finance_officer', 'management')`),
  check("users_name_length_check", sql`char_length(${table.name}) BETWEEN 2 AND 120`),
  check("users_email_check", sql`${table.email} = lower(btrim(${table.email})) AND char_length(${table.email}) <= 254 AND ${table.email} ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'`),
  check("users_password_length_check", sql`char_length(${table.password}) >= 8`),
  check("users_department_length_check", sql`${table.department} IS NULL OR char_length(${table.department}) <= 120`),
  check("users_phone_length_check", sql`${table.phone} IS NULL OR char_length(${table.phone}) <= 40`)
]);

export const passwordResets = pgTable("password_resets", {
  id: id(),
  user: uuid("user_id").notNull().unique().references(() => users.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  ...timestamps()
}, (table) => [index("password_resets_expires_at_idx").on(table.expiresAt)]);

export const researchers = pgTable("researchers", {
  id: id(), ...common(),
  user: uuid("user_id").notNull().unique().references(() => users.id, { onDelete: "cascade" }),
  employeeId: text("employee_id"),
  profilePhotoUrl: text("profile_photo_url"),
  college: text("college"),
  department: text("department"),
  campus: text("campus"),
  academicRank: text("academic_rank"),
  specialization: text("specialization"),
  biography: text("biography"),
  qualifications: jsonb("qualifications").notNull().default(sql`'[]'::jsonb`),
  researchInterests: jsonb("research_interests").notNull().default(sql`'[]'::jsonb`),
  experience: text("experience"),
  orcid: text("orcid")
}, (table) => [index("researchers_department_idx").on(table.department)]);

export const campuses = pgTable("campuses", {
  id: id(), ...common(),
  name: text("name").notNull().unique(),
  code: text("code").notNull().unique(),
  location: text("location").notNull(),
  contactEmail: text("contact_email"),
  phone: text("phone"),
  status: text("status").notNull().default("active")
}, (table) => [
  check("campuses_status_check", sql`${table.status} IN ('active', 'inactive')`),
  check("campuses_code_check", sql`${table.code} ~ '^[A-Z0-9-]+$' AND char_length(${table.code}) <= 24`),
  check("campuses_name_length_check", sql`char_length(${table.name}) <= 160`),
  check("campuses_location_length_check", sql`char_length(${table.location}) <= 240`),
  check("campuses_description_length_check", sql`${table.description} IS NULL OR char_length(${table.description}) <= 2000`),
  check("campuses_contact_email_check", sql`${table.contactEmail} IS NULL OR ${table.contactEmail} = '' OR (char_length(${table.contactEmail}) <= 254 AND ${table.contactEmail} = lower(btrim(${table.contactEmail})) AND ${table.contactEmail} ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$')`),
  check("campuses_phone_length_check", sql`${table.phone} IS NULL OR char_length(${table.phone}) <= 40`)
]);

export const colleges = pgTable("colleges", {
  id: id(), ...common(),
  name: text("name").notNull(),
  campus: text("campus").notNull()
}, (table) => [uniqueIndex("colleges_name_campus_unique").on(table.name, table.campus)]);

export const departments = pgTable("departments", {
  id: id(), ...common(),
  name: text("name").notNull(),
  college: text("college").notNull(),
  campus: text("campus")
}, (table) => [uniqueIndex("departments_name_college_unique").on(table.name, table.college)]);

export const researchAreas = pgTable("research_areas", {
  id: id(), ...common(),
  name: text("name").notNull().unique(),
  active: boolean("active").notNull().default(true)
});

export const proposals = pgTable("proposals", {
  id: id(), ...common(),
  title: text("title").notNull(),
  proposalNumber: text("proposal_number").unique(),
  abstract: text("abstract"),
  researchArea: text("research_area"),
  college: text("college"),
  department: text("department"),
  coInvestigators: jsonb("co_investigators").notNull().default(sql`'[]'::jsonb`),
  background: text("background"),
  problemStatement: text("problem_statement"),
  generalObjective: text("general_objective"),
  specificObjectives: jsonb("specific_objectives").notNull().default(sql`'[]'::jsonb`),
  methodology: text("methodology"),
  expectedOutcomes: text("expected_outcomes"),
  keywords: jsonb("keywords").notNull().default(sql`'[]'::jsonb`),
  attachment: uuid("attachment_id").references(() => documents.id, { onDelete: "set null" }),
  startDate: date("start_date", { mode: "date" }),
  endDate: date("end_date", { mode: "date" }),
  status: text("status").notNull().default("draft"),
  requestedBudget: numeric("requested_budget", { precision: 14, scale: 2, mode: "number" }).notNull().default(0)
}, (table) => [
  index("proposals_owner_status_idx").on(table.owner, table.status),
  index("proposals_created_at_idx").on(table.createdAt),
  check("proposals_status_check", sql`${table.status} IN ('draft', 'submitted', 'department_screening', 'college_review', 'directorate_review', 'revision_required', 'approved', 'rejected')`),
  check("proposals_budget_check", sql`${table.requestedBudget} >= 0`),
  check("proposals_title_length_check", sql`char_length(${table.title}) <= 240`),
  check("proposals_abstract_length_check", sql`${table.abstract} IS NULL OR char_length(${table.abstract}) <= 10000`),
  check("proposals_college_length_check", sql`${table.college} IS NULL OR char_length(${table.college}) <= 160`),
  check("proposals_department_length_check", sql`${table.department} IS NULL OR char_length(${table.department}) <= 160`),
  check("proposals_objective_length_check", sql`${table.generalObjective} IS NULL OR char_length(${table.generalObjective}) <= 5000`)
]);

export const proposalAssignments = pgTable("proposal_assignments", {
  id: id(),
  proposal: uuid("proposal_id").notNull().references(() => proposals.id, { onDelete: "cascade" }),
  reviewer: uuid("reviewer_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  stage: text("stage").notNull(),
  assignedBy: uuid("assigned_by").references(() => users.id, { onDelete: "set null" }),
  assignedAt: timestamp("assigned_at", { withTimezone: true }).notNull().defaultNow(),
  ...timestamps()
}, (table) => [index("proposal_assignments_stage_idx").on(table.proposal, table.stage)]);

export const proposalHistory = pgTable("proposal_history", {
  id: id(),
  proposal: uuid("proposal_id").notNull().references(() => proposals.id, { onDelete: "cascade" }),
  actor: uuid("actor_id").references(() => users.id, { onDelete: "set null" }),
  action: text("action"),
  comment: text("comment"),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  ...timestamps()
}, (table) => [index("proposal_history_proposal_idx").on(table.proposal, table.at)]);

export const reviews = pgTable("reviews", {
  id: id(), ...common(),
  proposal: uuid("proposal_id").notNull().references(() => proposals.id, { onDelete: "cascade" }),
  reviewer: uuid("reviewer_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  stage: text("stage").notNull(),
  decision: text("decision").notNull(),
  comments: text("comments").notNull()
}, (table) => [
  check("reviews_decision_check", sql`${table.decision} IN ('approve', 'reject', 'revision')`),
  check("reviews_comments_length_check", sql`char_length(${table.comments}) <= 10000`)
]);

export const ethicsApplications = pgTable("ethics_applications", {
  id: id(), ...common(),
  title: text("title").notNull(),
  project: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
  proposal: uuid("proposal_id").references(() => proposals.id, { onDelete: "set null" }),
  riskLevel: text("risk_level"),
  participantInformation: text("participant_information"),
  consentDocument: uuid("consent_document_id").references(() => documents.id, { onDelete: "set null" }),
  status: text("status").notNull().default("draft"),
  decision: text("decision"),
  comments: text("comments"),
  certificateNumber: text("certificate_number")
}, (table) => [
  check("ethics_status_check", sql`${table.status} IN ('draft', 'submitted', 'under_review', 'revision_required', 'approved', 'rejected')`),
  check("ethics_risk_level_check", sql`${table.riskLevel} IS NULL OR ${table.riskLevel} IN ('low', 'moderate', 'high')`)
]);

export const ethicsAssignments = pgTable("ethics_assignments", {
  id: id(),
  application: uuid("application_id").notNull().references(() => ethicsApplications.id, { onDelete: "cascade" }),
  reviewer: uuid("reviewer_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  ...timestamps()
}, (table) => [uniqueIndex("ethics_assignments_unique").on(table.application, table.reviewer)]);

export const ethicsReviewHistory = pgTable("ethics_review_history", {
  id: id(),
  application: uuid("application_id").notNull().references(() => ethicsApplications.id, { onDelete: "cascade" }),
  reviewer: uuid("reviewer_id").references(() => users.id, { onDelete: "set null" }),
  decision: text("decision"),
  comments: text("comments"),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  ...timestamps()
}, (table) => [index("ethics_review_history_application_idx").on(table.application, table.at)]);

export const projects = pgTable("projects", {
  id: id(), ...common(),
  title: text("title").notNull(),
  projectNumber: text("project_number").unique(),
  proposal: uuid("proposal_id").unique().references(() => proposals.id, { onDelete: "set null" }),
  principalInvestigator: uuid("principal_investigator_id").references(() => users.id, { onDelete: "set null" }),
  approvedBudget: numeric("approved_budget", { precision: 14, scale: 2, mode: "number" }).notNull().default(0),
  fundingSource: text("funding_source"),
  deliverables: jsonb("deliverables").notNull().default(sql`'[]'::jsonb`),
  objectives: jsonb("objectives").notNull().default(sql`'[]'::jsonb`),
  startDate: date("start_date", { mode: "date" }),
  endDate: date("end_date", { mode: "date" }),
  status: text("status").notNull().default("planned"),
  progress: integer("progress").notNull().default(0)
}, (table) => [
  index("projects_pi_status_idx").on(table.principalInvestigator, table.status),
  check("projects_status_check", sql`${table.status} IN ('planned', 'active', 'extended', 'on_hold', 'transferred', 'suspended', 'terminated', 'completed', 'cancelled')`),
  check("projects_progress_check", sql`${table.progress} BETWEEN 0 AND 100`),
  check("projects_budget_check", sql`${table.approvedBudget} >= 0`),
  check("projects_title_length_check", sql`char_length(${table.title}) <= 240`)
]);

export const projectMembers = pgTable("project_members", {
  id: id(),
  project: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  user: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  role: text("role").notNull().default("co_researcher"),
  addedBy: uuid("added_by").references(() => users.id, { onDelete: "set null" }),
  owner: uuid("owner_id").references(() => users.id, { onDelete: "set null" }),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  ...timestamps()
}, (table) => [
  uniqueIndex("project_members_project_user_unique").on(table.project, table.user),
  check("project_members_role_check", sql`${table.role} IN ('co_researcher', 'collaborator')`)
]);

export const progressReports = pgTable("progress_reports", {
  id: id(), ...common(),
  title: text("title").notNull(),
  project: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  period: text("period").notNull(),
  progress: integer("progress").notNull(),
  reportingStartDate: date("reporting_start_date", { mode: "date" }),
  reportingEndDate: date("reporting_end_date", { mode: "date" }),
  introduction: text("introduction"),
  activitiesUndertaken: text("activities_undertaken"),
  milestonesAchieved: jsonb("milestones_achieved").notNull().default(sql`'[]'::jsonb`),
  results: text("results"),
  discussion: text("discussion"),
  futureWorkPlan: text("future_work_plan"),
  expenditureSummary: jsonb("expenditure_summary").notNull().default(sql`'[]'::jsonb`),
  publications: jsonb("publications").notNull().default(sql`'[]'::jsonb`),
  ganttTimeline: jsonb("gantt_timeline").notNull().default(sql`'[]'::jsonb`),
  conclusion: text("conclusion"),
  accomplishments: text("accomplishments"),
  challenges: text("challenges"),
  nextSteps: text("next_steps"),
  feedback: text("feedback"),
  status: text("status").notNull().default("submitted")
}, (table) => [
  check("progress_reports_status_check", sql`${table.status} IN ('submitted', 'reviewed', 'approved', 'rejected', 'revision_required')`),
  check("progress_reports_progress_check", sql`${table.progress} BETWEEN 0 AND 100`),
  check("progress_reports_title_length_check", sql`char_length(${table.title}) <= 240`)
]);

export const milestones = pgTable("milestones", {
  id: id(), ...common(),
  project: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  dueDate: date("due_date", { mode: "date" }),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  status: text("status").notNull().default("pending")
}, (table) => [
  check("milestones_status_check", sql`${table.status} IN ('pending', 'in_progress', 'completed', 'delayed')`)
]);

export const finalReports = pgTable("final_reports", {
  id: id(), ...common(),
  project: uuid("project_id").notNull().unique().references(() => projects.id, { onDelete: "cascade" }),
  completionDetails: text("completion_details").notNull(),
  completionDate: date("completion_date", { mode: "date" }),
  financialSettlement: jsonb("financial_settlement").notNull().default(sql`'{}'::jsonb`),
  document: uuid("document_id").references(() => documents.id, { onDelete: "set null" }),
  status: text("status").notNull().default("submitted"),
  reviewedBy: uuid("reviewed_by").references(() => users.id, { onDelete: "set null" }),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  reviewComment: text("review_comment")
}, (table) => [
  check("final_reports_status_check", sql`${table.status} IN ('submitted', 'under_review', 'approved', 'rejected', 'revision_required')`)
]);

export const extensionRequests = pgTable("extension_requests", {
  id: id(), ...common(),
  project: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  requestedEndDate: date("requested_end_date", { mode: "date" }).notNull(),
  reason: text("reason").notNull(),
  supportingDocument: uuid("supporting_document_id").references(() => documents.id, { onDelete: "set null" }),
  status: text("status").notNull().default("submitted"),
  reviewedBy: uuid("reviewed_by").references(() => users.id, { onDelete: "set null" }),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  effectiveEndDate: date("effective_end_date", { mode: "date" }),
  reviewComment: text("review_comment")
}, (table) => [
  check("extension_requests_status_check", sql`${table.status} IN ('draft', 'submitted', 'under_review', 'approved', 'rejected')`)
]);

export const transferRequests = pgTable("transfer_requests", {
  id: id(), ...common(),
  project: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  currentPi: uuid("current_pi_id").notNull().references(() => users.id, { onDelete: "restrict" }),
  proposedPi: uuid("proposed_pi_id").notNull().references(() => users.id, { onDelete: "restrict" }),
  reason: text("reason").notNull(),
  supportingDocument: uuid("supporting_document_id").references(() => documents.id, { onDelete: "set null" }),
  status: text("status").notNull().default("submitted"),
  reviewedBy: uuid("reviewed_by").references(() => users.id, { onDelete: "set null" }),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  effectiveAt: timestamp("effective_at", { withTimezone: true }),
  reviewComment: text("review_comment")
}, (table) => [
  check("transfer_requests_status_check", sql`${table.status} IN ('draft', 'submitted', 'under_review', 'approved', 'rejected')`)
]);

export const suspensionRequests = pgTable("suspension_requests", {
  id: id(), ...common(),
  project: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  reason: text("reason").notNull(),
  effectiveDate: date("effective_date", { mode: "date" }),
  status: text("status").notNull().default("submitted"),
  reviewedBy: uuid("reviewed_by").references(() => users.id, { onDelete: "set null" }),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  reviewComment: text("review_comment")
}, (table) => [
  check("suspension_requests_status_check", sql`${table.status} IN ('draft', 'submitted', 'under_review', 'approved', 'rejected')`)
]);

export const terminationRequests = pgTable("termination_requests", {
  id: id(), ...common(),
  project: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  reason: text("reason").notNull(),
  effectiveDate: date("effective_date", { mode: "date" }),
  financialImplications: text("financial_implications"),
  status: text("status").notNull().default("submitted"),
  reviewedBy: uuid("reviewed_by").references(() => users.id, { onDelete: "set null" }),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  reviewComment: text("review_comment")
}, (table) => [
  check("termination_requests_status_check", sql`${table.status} IN ('draft', 'submitted', 'under_review', 'approved', 'rejected')`)
]);

export const approvalRecords = pgTable("approval_records", {
  id: id(), ...common(),
  targetType: text("target_type").notNull(),
  targetId: uuid("target_id").notNull(),
  decision: text("decision").notNull(),
  stage: text("stage"),
  comment: text("comment"),
  actor: uuid("actor_id").references(() => users.id, { onDelete: "set null" }),
  decidedAt: timestamp("decided_at", { withTimezone: true }).notNull().defaultNow()
}, (table) => [
  index("approval_records_target_idx").on(table.targetType, table.targetId),
  check("approval_records_decision_check", sql`${table.decision} IN ('approved', 'rejected', 'revision_required')`)
]);

export const budgets = pgTable("budgets", {
  id: id(), ...common(),
  project: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  amount: numeric("amount", { precision: 14, scale: 2, mode: "number" }).notNull(),
  category: text("category").notNull(),
  fundingSource: text("funding_source"),
  fiscalYear: text("fiscal_year")
});

export const budgetCategories = pgTable("budget_categories", {
  id: id(), ...common(),
  name: text("name").notNull().unique(),
  code: text("code").notNull().unique(),
  active: boolean("active").notNull().default(true)
}, (table) => [
  check("budget_categories_code_check", sql`${table.code} ~ '^[A-Z0-9_-]+$'`)
]);

export const budgetInstallments = pgTable("budget_installments", {
  id: id(), ...common(),
  project: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  budget: uuid("budget_id").references(() => budgets.id, { onDelete: "set null" }),
  installmentNumber: integer("installment_number").notNull(),
  amount: numeric("amount", { precision: 14, scale: 2, mode: "string" }).notNull(),
  dueDate: date("due_date", { mode: "date" }),
  releasedAmount: numeric("released_amount", { precision: 14, scale: 2, mode: "string" }).notNull().default("0"),
  status: text("status").notNull().default("planned")
}, (table) => [
  uniqueIndex("budget_installments_project_number_unique").on(table.project, table.installmentNumber),
  check("budget_installments_number_check", sql`${table.installmentNumber} >= 1`),
  check("budget_installments_amount_check", sql`${table.amount} >= 0`),
  check("budget_installments_status_check", sql`${table.status} IN ('planned', 'requested', 'approved', 'released', 'cancelled')`)
]);

export const withdrawalRequests = pgTable("withdrawal_requests", {
  id: id(), ...common(),
  project: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  installment: uuid("installment_id").references(() => budgetInstallments.id, { onDelete: "set null" }),
  amount: numeric("amount", { precision: 14, scale: 2, mode: "string" }).notNull(),
  purpose: text("purpose").notNull(),
  status: text("status").notNull().default("submitted"),
  reviewedBy: uuid("reviewed_by").references(() => users.id, { onDelete: "set null" }),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  reviewComment: text("review_comment")
}, (table) => [
  check("withdrawal_requests_amount_check", sql`${table.amount} >= 0`),
  check("withdrawal_requests_status_check", sql`${table.status} IN ('draft', 'submitted', 'under_review', 'approved', 'rejected', 'paid')`)
]);

export const advanceSettlements = pgTable("advance_settlements", {
  id: id(), ...common(),
  project: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  installment: uuid("installment_id").references(() => budgetInstallments.id, { onDelete: "set null" }),
  settlementDate: date("settlement_date", { mode: "date" }).notNull(),
  previousAdvance: numeric("previous_advance", { precision: 14, scale: 2, mode: "string" }).notNull().default("0"),
  usedAmount: numeric("used_amount", { precision: 14, scale: 2, mode: "string" }).notNull().default("0"),
  remainingAmount: numeric("remaining_amount", { precision: 14, scale: 2, mode: "string" }).notNull().default("0"),
  returnedAmount: numeric("returned_amount", { precision: 14, scale: 2, mode: "string" }).notNull().default("0"),
  status: text("status").notNull().default("submitted"),
  reviewedBy: uuid("reviewed_by").references(() => users.id, { onDelete: "set null" }),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  reviewComment: text("review_comment")
}, (table) => [
  check("advance_settlements_status_check", sql`${table.status} IN ('draft', 'submitted', 'under_review', 'approved', 'rejected')`),
  check("advance_settlements_amounts_check", sql`${table.previousAdvance} >= 0 AND ${table.usedAmount} >= 0 AND ${table.remainingAmount} >= 0 AND ${table.returnedAmount} >= 0`)
]);

export const paymentRequests = pgTable("payment_requests", {
  id: id(), ...common(),
  project: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  withdrawal: uuid("withdrawal_id").references(() => withdrawalRequests.id, { onDelete: "set null" }),
  amount: numeric("amount", { precision: 14, scale: 2, mode: "string" }).notNull(),
  status: text("status").notNull().default("submitted"),
  supportingDocument: uuid("supporting_document_id").references(() => documents.id, { onDelete: "set null" }),
  verifiedBy: uuid("verified_by").references(() => users.id, { onDelete: "set null" }),
  verifiedAt: timestamp("verified_at", { withTimezone: true }),
  verificationComment: text("verification_comment")
}, (table) => [
  check("payment_requests_amount_check", sql`${table.amount} >= 0`),
  check("payment_requests_status_check", sql`${table.status} IN ('draft', 'submitted', 'verified', 'approved', 'rejected', 'recorded')`)
]);

export const paymentTransactions = pgTable("payment_transactions", {
  id: id(), ...common(),
  paymentRequest: uuid("payment_request_id").notNull().references(() => paymentRequests.id, { onDelete: "cascade" }),
  amount: numeric("amount", { precision: 14, scale: 2, mode: "string" }).notNull(),
  paymentDate: date("payment_date", { mode: "date" }).notNull(),
  paymentMethod: text("payment_method").notNull(),
  transactionReference: text("transaction_reference"),
  receiptDocument: uuid("receipt_document_id").references(() => documents.id, { onDelete: "set null" }),
  recordedBy: uuid("recorded_by").references(() => users.id, { onDelete: "set null" })
}, (table) => [
  check("payment_transactions_amount_check", sql`${table.amount} >= 0`)
]);

export const fundingOpportunities = pgTable("funding_opportunities", {
  id: id(), ...common(),
  title: text("title").notNull(),
  fundingSource: text("funding_source").notNull(),
  amount: numeric("amount", { precision: 14, scale: 2, mode: "number" }),
  openDate: date("open_date", { mode: "date" }),
  deadline: date("deadline", { mode: "date" }),
  eligibility: text("eligibility"),
  status: text("status").notNull().default("open")
}, (table) => [
  check("funding_opportunities_status_check", sql`${table.status} IN ('upcoming', 'open', 'closed', 'awarded')`),
  check("funding_opportunities_amount_check", sql`${table.amount} IS NULL OR ${table.amount} >= 0`)
]);

export const grantApplications = pgTable("grant_applications", {
  id: id(), ...common(),
  title: text("title").notNull(),
  opportunity: uuid("opportunity_id").notNull().references(() => fundingOpportunities.id, { onDelete: "restrict" }),
  proposal: uuid("proposal_id").references(() => proposals.id, { onDelete: "set null" }),
  applicant: uuid("applicant_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  requestedAmount: numeric("requested_amount", { precision: 14, scale: 2, mode: "number" }).notNull(),
  status: text("status").notNull().default("draft"),
  submittedAt: timestamp("submitted_at", { withTimezone: true })
}, (table) => [
  check("grant_applications_status_check", sql`${table.status} IN ('draft', 'submitted', 'under_review', 'awarded', 'rejected')`),
  check("grant_applications_amount_check", sql`${table.requestedAmount} >= 0`)
]);

export const grantApplicationHistory = pgTable("grant_application_history", {
  id: id(),
  application: uuid("application_id").notNull().references(() => grantApplications.id, { onDelete: "cascade" }),
  actor: uuid("actor_id").references(() => users.id, { onDelete: "set null" }),
  status: text("status"),
  comments: text("comments"),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  ...timestamps()
}, (table) => [index("grant_application_history_idx").on(table.application, table.at)]);

export const expenditures = pgTable("expenditures", {
  id: id(), ...common(),
  project: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  budget: uuid("budget_id").references(() => budgets.id, { onDelete: "set null" }),
  amount: numeric("amount", { precision: 14, scale: 2, mode: "number" }).notNull(),
  category: text("category").notNull(),
  incurredAt: timestamp("incurred_at", { withTimezone: true }).notNull().defaultNow(),
  status: text("status").notNull().default("pending"),
  reviewedBy: uuid("reviewed_by").references(() => users.id, { onDelete: "set null" }),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  reviewComment: text("review_comment"),
  receiptDocument: uuid("receipt_document_id").references(() => documents.id, { onDelete: "set null" })
}, (table) => [
  check("expenditures_status_check", sql`${table.status} IN ('pending', 'approved', 'rejected')`),
  check("expenditures_amount_check", sql`${table.amount} >= 0`)
]);

export const documents = pgTable("documents", {
  id: id(), ...common(),
  originalName: text("original_name").notNull(),
  storedName: text("stored_name").notNull().unique(),
  mimeType: text("mime_type").notNull(),
  size: integer("size").notNull(),
  category: text("category"),
  relatedType: text("related_type"),
  relatedId: uuid("related_id"),
  previousVersion: uuid("previous_version_id").references(() => documents.id, { onDelete: "set null" }),
  versionGroup: text("version_group").notNull(),
  version: integer("version").notNull().default(1),
  isLatest: boolean("is_latest").notNull().default(true),
  access: text("access").notNull().default("private")
}, (table) => [
  index("documents_version_group_idx").on(table.versionGroup),
  index("documents_latest_created_idx").on(table.isLatest, table.createdAt),
  check("documents_version_positive_check", sql`${table.version} >= 1`),
  check("documents_access_check", sql`${table.access} IN ('private', 'project', 'university')`),
  check("documents_size_check", sql`${table.size} >= 0`)
]);

export const publications = pgTable("publications", {
  id: id(), ...common(),
  title: text("title").notNull(),
  publicationNumber: text("publication_number"),
  academicYear: text("academic_year"),
  publicationType: text("publication_type"),
  journalType: text("journal_type"),
  authorType: text("author_type"),
  authorCategory: text("author_category"),
  academicRank: text("academic_rank"),
  qualification: text("qualification"),
  affiliation: text("affiliation"),
  project: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
  authors: jsonb("authors").notNull().default(sql`'[]'::jsonb`),
  journal: text("journal"),
  year: integer("year"),
  doi: text("doi"),
  type: text("type"),
  abstract: text("abstract"),
  keywords: jsonb("keywords").notNull().default(sql`'[]'::jsonb`)
}, (table) => [
  check("publications_title_length_check", sql`char_length(${table.title}) <= 240`),
  check("publications_year_range_check", sql`${table.year} IS NULL OR ${table.year} BETWEEN 1900 AND 2200`)
]);

export const publicationAuthors = pgTable("publication_authors", {
  id: id(),
  publication: uuid("publication_id").notNull().references(() => publications.id, { onDelete: "cascade" }),
  author: uuid("author_id").references(() => users.id, { onDelete: "set null" }),
  name: text("name").notNull(),
  authorTypeCode: text("author_type_code"),
  authorCategoryCode: text("author_category_code"),
  affiliation: text("affiliation"),
  ...timestamps()
}, (table) => [
  uniqueIndex("publication_authors_unique").on(table.publication, table.name)
]);

export const announcements = pgTable("announcements", {
  id: id(), ...common(),
  title: text("title").notNull(),
  body: text("body").notNull(),
  status: text("status").notNull().default("draft"),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  expiresAt: timestamp("expires_at", { withTimezone: true })
}, (table) => [
  check("announcements_status_check", sql`${table.status} IN ('draft', 'published')`)
]);

export const collaborations = pgTable("collaborations", {
  id: id(), ...common(),
  partnerInstitution: text("partner_institution").notNull(),
  project: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
  agreementDate: date("agreement_date", { mode: "date" }),
  contactEmail: text("contact_email"),
  status: text("status").notNull().default("proposed")
}, (table) => [
  check("collaborations_status_check", sql`${table.status} IN ('proposed', 'active', 'completed')`)
]);

export const notifications = pgTable("notifications", {
  id: id(), ...common(),
  recipient: uuid("recipient_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  message: text("message").notNull(),
  readAt: timestamp("read_at", { withTimezone: true }),
  link: text("link")
}, (table) => [index("notifications_recipient_read_idx").on(table.recipient, table.readAt)]);

export const activities = pgTable("activities", {
  id: id(), ...common(),
  action: text("action"),
  targetType: text("target_type"),
  targetId: uuid("target_id")
}, (table) => [index("activities_created_at_idx").on(table.createdAt)]);

export const auditLogs = pgTable("audit_logs", {
  id: id(), ...common(),
  actor: uuid("actor_id").references(() => users.id, { onDelete: "set null" }),
  action: text("action").notNull(),
  targetType: text("target_type"),
  targetId: uuid("target_id"),
  ip: text("ip"),
  details: text("details")
}, (table) => [index("audit_logs_created_at_idx").on(table.createdAt)]);

export const systemSettings = pgTable("system_settings", {
  id: id(), ...common(),
  key: text("key").notNull().unique(),
  value: jsonb("value")
});

export const schema = {
  users, passwordResets, researchers, campuses, colleges, departments, researchAreas,
  proposals, proposalAssignments, proposalHistory, reviews, ethicsApplications,
  ethicsAssignments, ethicsReviewHistory, projects, projectMembers, progressReports,
  milestones, finalReports, extensionRequests, transferRequests, suspensionRequests,
  terminationRequests, approvalRecords, budgets, budgetCategories, budgetInstallments,
  withdrawalRequests, advanceSettlements, paymentRequests, paymentTransactions,
  fundingOpportunities, grantApplications, grantApplicationHistory, expenditures,
  documents, publications, publicationAuthors, announcements, collaborations,
  notifications, activities, auditLogs, systemSettings
};

export const resources = {
  researchers, campuses, colleges, departments, researchAreas, proposals, reviews,
  ethicsApplications, projects, progressReports, milestones, budgets,
  finalReports, extensionRequests, transferRequests, suspensionRequests, terminationRequests,
  budgetCategories, budgetInstallments, withdrawalRequests, advanceSettlements,
  paymentRequests, paymentTransactions, fundingOpportunities, grantApplications, expenditures, publications,
  announcements, collaborations, notifications, activities, auditLogs, systemSettings
};

export const tableColumns = (table) => Object.fromEntries(
  Object.entries(table).filter(([key, value]) => key !== "_" && value && typeof value === "object" && "name" in value)
);
