ALTER TABLE "announcements" ADD CONSTRAINT "announcements_status_check" CHECK ("announcements"."status" IN ('draft', 'published'));--> statement-breakpoint
ALTER TABLE "campuses" ADD CONSTRAINT "campuses_status_check" CHECK ("campuses"."status" IN ('active', 'inactive'));--> statement-breakpoint
ALTER TABLE "campuses" ADD CONSTRAINT "campuses_code_check" CHECK ("campuses"."code" ~ '^[A-Z0-9-]+$');--> statement-breakpoint
ALTER TABLE "collaborations" ADD CONSTRAINT "collaborations_status_check" CHECK ("collaborations"."status" IN ('proposed', 'active', 'completed'));--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_version_positive_check" CHECK ("documents"."version" >= 1);--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_access_check" CHECK ("documents"."access" IN ('private', 'project', 'university'));--> statement-breakpoint
ALTER TABLE "ethics_applications" ADD CONSTRAINT "ethics_status_check" CHECK ("ethics_applications"."status" IN ('draft', 'submitted', 'under_review', 'revision_required', 'approved', 'rejected'));--> statement-breakpoint
ALTER TABLE "ethics_applications" ADD CONSTRAINT "ethics_risk_level_check" CHECK ("ethics_applications"."risk_level" IS NULL OR "ethics_applications"."risk_level" IN ('low', 'moderate', 'high'));--> statement-breakpoint
ALTER TABLE "expenditures" ADD CONSTRAINT "expenditures_status_check" CHECK ("expenditures"."status" IN ('pending', 'approved', 'rejected'));--> statement-breakpoint
ALTER TABLE "expenditures" ADD CONSTRAINT "expenditures_amount_check" CHECK ("expenditures"."amount" >= 0);--> statement-breakpoint
ALTER TABLE "funding_opportunities" ADD CONSTRAINT "funding_opportunities_status_check" CHECK ("funding_opportunities"."status" IN ('upcoming', 'open', 'closed', 'awarded'));--> statement-breakpoint
ALTER TABLE "funding_opportunities" ADD CONSTRAINT "funding_opportunities_amount_check" CHECK ("funding_opportunities"."amount" IS NULL OR "funding_opportunities"."amount" >= 0);--> statement-breakpoint
ALTER TABLE "grant_applications" ADD CONSTRAINT "grant_applications_status_check" CHECK ("grant_applications"."status" IN ('draft', 'submitted', 'under_review', 'awarded', 'rejected'));--> statement-breakpoint
ALTER TABLE "grant_applications" ADD CONSTRAINT "grant_applications_amount_check" CHECK ("grant_applications"."requested_amount" >= 0);--> statement-breakpoint
ALTER TABLE "milestones" ADD CONSTRAINT "milestones_status_check" CHECK ("milestones"."status" IN ('pending', 'in_progress', 'completed', 'delayed'));--> statement-breakpoint
ALTER TABLE "progress_reports" ADD CONSTRAINT "progress_reports_status_check" CHECK ("progress_reports"."status" IN ('submitted', 'reviewed', 'revision_required'));--> statement-breakpoint
ALTER TABLE "progress_reports" ADD CONSTRAINT "progress_reports_progress_check" CHECK ("progress_reports"."progress" BETWEEN 0 AND 100);--> statement-breakpoint
ALTER TABLE "project_members" ADD CONSTRAINT "project_members_role_check" CHECK ("project_members"."role" IN ('co_researcher', 'collaborator'));--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_status_check" CHECK ("projects"."status" IN ('planned', 'active', 'on_hold', 'completed', 'cancelled'));--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_progress_check" CHECK ("projects"."progress" BETWEEN 0 AND 100);--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_budget_check" CHECK ("projects"."approved_budget" >= 0);--> statement-breakpoint
ALTER TABLE "proposals" ADD CONSTRAINT "proposals_status_check" CHECK ("proposals"."status" IN ('draft', 'submitted', 'department_screening', 'college_review', 'directorate_review', 'revision_required', 'approved', 'rejected'));--> statement-breakpoint
ALTER TABLE "proposals" ADD CONSTRAINT "proposals_budget_check" CHECK ("proposals"."requested_budget" >= 0);--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_decision_check" CHECK ("reviews"."decision" IN ('approve', 'reject', 'revision'));--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_role_check" CHECK ("users"."role" IN ('super_admin', 'directorate_admin', 'research_coordinator', 'college_coordinator', 'department_coordinator', 'principal_investigator', 'co_researcher', 'ethics_reviewer', 'finance_officer', 'management'));