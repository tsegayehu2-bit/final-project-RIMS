import assert from "node:assert/strict";
import test from "node:test";
import { ROLES, RESOURCES } from "../models/index.js";
import {
  ethicsAssignments,
  ethicsReviewHistory,
  grantApplicationHistory,
  projectMembers,
  proposalAssignments,
  proposalHistory,
  users
} from "../db/schema.js";
import { dashboardProposalStatuses } from "../routes/resources.js";

test("the system defines the existing role set", () => {
  assert.equal(ROLES.length, 10);
  assert.ok(ROLES.includes("super_admin"));
  assert.ok(ROLES.includes("ethics_reviewer"));
});

test("proposal dashboard counts keep active work distinct from pending approvals", () => {
  assert.deepEqual(dashboardProposalStatuses.pendingApproval, ["submitted", "department_screening", "college_review", "directorate_review"]);
  assert.ok(dashboardProposalStatuses.active.includes("revision_required"));
  assert.ok(!dashboardProposalStatuses.pendingApproval.includes("revision_required"));
  assert.ok(!dashboardProposalStatuses.active.includes("approved"));
});

test("every persisted application resource maps to a PostgreSQL table", () => {
  assert.ok(Object.keys(RESOURCES).length >= 22);
  assert.ok(RESOURCES.proposals.table);
  assert.ok(RESOURCES.researchers.table);
  assert.ok(RESOURCES.auditLogs.table);
  assert.ok(RESOURCES.withdrawalRequests.table);
  assert.ok(RESOURCES.advanceSettlements.table);
  assert.ok(RESOURCES.extensionRequests.table);
  assert.ok(RESOURCES.transferRequests.table);
  assert.equal(users.id.name, "id");
});

test("workflow references use normalized relational tables", () => {
  assert.equal(projectMembers.project.name, "project_id");
  assert.equal(proposalAssignments.reviewer.name, "reviewer_id");
  assert.equal(proposalHistory.proposal.name, "proposal_id");
  assert.equal(ethicsAssignments.application.name, "application_id");
  assert.equal(ethicsReviewHistory.application.name, "application_id");
  assert.equal(grantApplicationHistory.application.name, "application_id");
});
