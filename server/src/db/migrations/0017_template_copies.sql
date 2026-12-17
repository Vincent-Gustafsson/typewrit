ALTER TABLE "projects" ADD COLUMN "template_of" uuid;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_template_of_projects_id_fk" FOREIGN KEY ("template_of") REFERENCES "public"."projects"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "projects_template_of_idx" ON "projects" USING btree ("template_of");--> statement-breakpoint
ALTER TABLE "templates" DROP COLUMN "uses";