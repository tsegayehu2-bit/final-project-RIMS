import { resources } from "../db/schema.js";

export const ROLES = [
  "super_admin",
  "directorate_admin",
  "research_coordinator",
  "college_coordinator",
  "department_coordinator",
  "principal_investigator",
  "co_researcher",
  "ethics_reviewer",
  "finance_officer",
  "management"
];

const allRoles = [...ROLES];

export const RESOURCES = {
  researchers: { table: resources.researchers, read: allRoles, write: ["super_admin", "directorate_admin", "research_coordinator"], ownerField: "user", search: ["department", "campus"] },
  campuses: { table: resources.campuses, read: ["super_admin", "directorate_admin", "research_coordinator", "college_coordinator", "department_coordinator", "management", "principal_investigator", "co_researcher"], write: ["super_admin", "directorate_admin"], search: ["name", "code", "location", "contactEmail", "phone", "status"] },
  colleges: { table: resources.colleges, read: ["super_admin", "directorate_admin", "research_coordinator", "college_coordinator", "department_coordinator", "management", "principal_investigator", "co_researcher"], write: ["super_admin", "directorate_admin"], search: ["name", "campus"] },
  departments: { table: resources.departments, read: ["super_admin", "directorate_admin", "research_coordinator", "college_coordinator", "department_coordinator", "management", "principal_investigator", "co_researcher"], write: ["super_admin", "directorate_admin"], search: ["name", "college", "campus"] },
  researchAreas: { table: resources.researchAreas, read: allRoles, write: ["super_admin", "directorate_admin", "research_coordinator"], search: ["name"] },
  proposals: { table: resources.proposals, read: allRoles, write: ["super_admin", "directorate_admin", "research_coordinator", "college_coordinator", "department_coordinator", "principal_investigator"], ownerField: "owner", reviewerWideRead: true, search: ["title", "proposalNumber", "status", "researchArea"] },
  reviews: { table: resources.reviews, read: ["super_admin", "directorate_admin", "research_coordinator", "college_coordinator", "department_coordinator", "ethics_reviewer"], write: ["super_admin", "directorate_admin", "research_coordinator"], ownerField: "reviewer", search: ["stage", "decision"] },
  ethicsApplications: { table: resources.ethicsApplications, read: allRoles, write: ["super_admin", "directorate_admin", "principal_investigator", "ethics_reviewer"], ownerField: "owner", reviewerWideRead: false, ethicsReviewerWideRead: true, search: ["title", "status", "certificateNumber"] },
  projects: { table: resources.projects, read: allRoles, write: ["super_admin", "directorate_admin", "research_coordinator", "principal_investigator"], ownerField: "principalInvestigator", memberField: "projectMembers", search: ["title", "status"] },
  progressReports: { table: resources.progressReports, read: allRoles, write: ["super_admin", "directorate_admin", "research_coordinator", "principal_investigator", "co_researcher"], ownerField: "owner", search: ["period", "status"] },
  milestones: { table: resources.milestones, read: allRoles, write: ["super_admin", "directorate_admin", "research_coordinator", "principal_investigator"], ownerField: "owner", search: ["title", "status"] },
  budgets: { table: resources.budgets, read: ["super_admin", "directorate_admin", "research_coordinator", "finance_officer", "management"], write: ["super_admin", "directorate_admin", "finance_officer"], search: ["category", "fiscalYear"] },
  fundingOpportunities: { table: resources.fundingOpportunities, read: allRoles, write: ["super_admin", "directorate_admin", "research_coordinator"], search: ["title", "fundingSource", "status"] },
  grantApplications: { table: resources.grantApplications, read: allRoles, write: ["super_admin", "directorate_admin", "research_coordinator", "principal_investigator", "co_researcher"], ownerField: "applicant", search: ["title", "status"] },
  expenditures: { table: resources.expenditures, read: ["super_admin", "directorate_admin", "research_coordinator", "finance_officer", "management"], write: ["super_admin", "directorate_admin", "finance_officer"], search: ["category", "status"] },
  budgetCategories: { table: resources.budgetCategories, read: allRoles, write: ["super_admin", "directorate_admin", "finance_officer"], search: ["name", "code"] },
  budgetInstallments: { table: resources.budgetInstallments, read: allRoles, write: ["super_admin", "directorate_admin", "finance_officer"], ownerField: "owner", search: ["status", "title"] },
  withdrawalRequests: { table: resources.withdrawalRequests, read: allRoles, write: ["super_admin", "directorate_admin", "finance_officer", "principal_investigator", "co_researcher"], ownerField: "owner", search: ["purpose", "status"] },
  advanceSettlements: { table: resources.advanceSettlements, read: allRoles, write: ["super_admin", "directorate_admin", "finance_officer", "principal_investigator", "co_researcher"], ownerField: "owner", search: ["status"] },
  paymentRequests: { table: resources.paymentRequests, read: allRoles, write: ["super_admin", "directorate_admin", "finance_officer", "principal_investigator", "co_researcher"], ownerField: "owner", search: ["status"] },
  paymentTransactions: { table: resources.paymentTransactions, read: ["super_admin", "directorate_admin", "finance_officer", "management", "research_coordinator"], write: ["super_admin", "directorate_admin", "finance_officer"], search: ["paymentMethod", "transactionReference"] },
  finalReports: { table: resources.finalReports, read: allRoles, write: ["super_admin", "directorate_admin", "research_coordinator", "principal_investigator", "co_researcher"], ownerField: "owner", search: ["status", "completionDetails"] },
  extensionRequests: { table: resources.extensionRequests, read: allRoles, write: ["super_admin", "directorate_admin", "research_coordinator", "principal_investigator", "co_researcher"], ownerField: "owner", search: ["status", "reason"] },
  transferRequests: { table: resources.transferRequests, read: allRoles, write: ["super_admin", "directorate_admin", "research_coordinator", "principal_investigator"], ownerField: "owner", search: ["status", "reason"] },
  suspensionRequests: { table: resources.suspensionRequests, read: allRoles, write: ["super_admin", "directorate_admin", "research_coordinator", "principal_investigator"], ownerField: "owner", search: ["status", "reason"] },
  terminationRequests: { table: resources.terminationRequests, read: allRoles, write: ["super_admin", "directorate_admin", "research_coordinator", "principal_investigator"], ownerField: "owner", search: ["status", "reason"] },
  publications: { table: resources.publications, read: allRoles, write: ["super_admin", "directorate_admin", "research_coordinator", "principal_investigator", "co_researcher"], ownerField: "owner", search: ["title", "journal", "doi", "year"] },
  announcements: { table: resources.announcements, read: allRoles, write: ["super_admin", "directorate_admin", "research_coordinator"], search: ["title", "body", "status"] },
  collaborations: { table: resources.collaborations, read: allRoles, write: ["super_admin", "directorate_admin", "research_coordinator"], search: ["title", "partnerInstitution", "status"] },
  notifications: { table: resources.notifications, read: allRoles, write: ["super_admin", "directorate_admin"], ownerField: "recipient", search: ["message"] },
  activities: { table: resources.activities, read: ["super_admin", "directorate_admin", "research_coordinator", "management"], write: [], search: ["action", "targetType"] },
  auditLogs: { table: resources.auditLogs, read: ["super_admin", "directorate_admin"], write: [], search: ["action", "targetType"] },
  systemSettings: { table: resources.systemSettings, read: ["super_admin", "directorate_admin"], write: ["super_admin"], search: ["key"] }
};
