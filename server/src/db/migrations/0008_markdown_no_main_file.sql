ALTER TABLE "projects" ALTER COLUMN "main_file" DROP NOT NULL;--> statement-breakpoint
UPDATE "projects" SET "main_file" = NULL WHERE "type" = 'markdown';--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_main_file_check" CHECK (("projects"."type" = 'markdown') = ("projects"."main_file" IS NULL));