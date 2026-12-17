CREATE TABLE "template_reports" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"project_id" uuid NOT NULL,
	"reason" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "templates" ADD COLUMN "listing" text DEFAULT 'none' NOT NULL;--> statement-breakpoint
ALTER TABLE "templates" ADD COLUMN "listed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "templates" ADD COLUMN "has_thumb" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "templates" ADD COLUMN "excerpt" text;--> statement-breakpoint
ALTER TABLE "template_reports" ADD CONSTRAINT "template_reports_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "template_reports_project_idx" ON "template_reports" USING btree ("project_id");