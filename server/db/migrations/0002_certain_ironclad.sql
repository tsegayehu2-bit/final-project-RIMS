ALTER TABLE "campuses" DROP CONSTRAINT "campuses_code_check";--> statement-breakpoint
ALTER TABLE "campuses" ADD CONSTRAINT "campuses_name_length_check" CHECK (char_length("campuses"."name") <= 160);--> statement-breakpoint
ALTER TABLE "campuses" ADD CONSTRAINT "campuses_location_length_check" CHECK (char_length("campuses"."location") <= 240);--> statement-breakpoint
ALTER TABLE "campuses" ADD CONSTRAINT "campuses_description_length_check" CHECK ("campuses"."description" IS NULL OR char_length("campuses"."description") <= 2000);--> statement-breakpoint
ALTER TABLE "campuses" ADD CONSTRAINT "campuses_contact_email_check" CHECK ("campuses"."contact_email" IS NULL OR "campuses"."contact_email" = '' OR (char_length("campuses"."contact_email") <= 254 AND "campuses"."contact_email" = lower(btrim("campuses"."contact_email")) AND "campuses"."contact_email" ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'));--> statement-breakpoint
ALTER TABLE "campuses" ADD CONSTRAINT "campuses_phone_length_check" CHECK ("campuses"."phone" IS NULL OR char_length("campuses"."phone") <= 40);--> statement-breakpoint
ALTER TABLE "campuses" ADD CONSTRAINT "campuses_code_check" CHECK ("campuses"."code" ~ '^[A-Z0-9-]+$' AND char_length("campuses"."code") <= 24);--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_size_check" CHECK ("documents"."size" >= 0);--> statement-breakpoint
ALTER TABLE "progress_reports" ADD CONSTRAINT "progress_reports_title_length_check" CHECK (char_length("progress_reports"."title") <= 240);--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_title_length_check" CHECK (char_length("projects"."title") <= 240);--> statement-breakpoint
ALTER TABLE "proposals" ADD CONSTRAINT "proposals_title_length_check" CHECK (char_length("proposals"."title") <= 240);--> statement-breakpoint
ALTER TABLE "proposals" ADD CONSTRAINT "proposals_abstract_length_check" CHECK ("proposals"."abstract" IS NULL OR char_length("proposals"."abstract") <= 10000);--> statement-breakpoint
ALTER TABLE "proposals" ADD CONSTRAINT "proposals_college_length_check" CHECK ("proposals"."college" IS NULL OR char_length("proposals"."college") <= 160);--> statement-breakpoint
ALTER TABLE "proposals" ADD CONSTRAINT "proposals_department_length_check" CHECK ("proposals"."department" IS NULL OR char_length("proposals"."department") <= 160);--> statement-breakpoint
ALTER TABLE "proposals" ADD CONSTRAINT "proposals_objective_length_check" CHECK ("proposals"."general_objective" IS NULL OR char_length("proposals"."general_objective") <= 5000);--> statement-breakpoint
ALTER TABLE "publications" ADD CONSTRAINT "publications_title_length_check" CHECK (char_length("publications"."title") <= 240);--> statement-breakpoint
ALTER TABLE "publications" ADD CONSTRAINT "publications_year_range_check" CHECK ("publications"."year" IS NULL OR "publications"."year" BETWEEN 1900 AND 2200);--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_comments_length_check" CHECK (char_length("reviews"."comments") <= 10000);--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_name_length_check" CHECK (char_length("users"."name") BETWEEN 2 AND 120);--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_email_check" CHECK ("users"."email" = lower(btrim("users"."email")) AND char_length("users"."email") <= 254 AND "users"."email" ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$');--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_password_length_check" CHECK (char_length("users"."password") >= 8);--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_department_length_check" CHECK ("users"."department" IS NULL OR char_length("users"."department") <= 120);--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_phone_length_check" CHECK ("users"."phone" IS NULL OR char_length("users"."phone") <= 40);