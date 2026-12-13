CREATE TABLE "compiles" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"project_id" uuid,
	"user_id" text,
	"reason" text NOT NULL,
	"engine" text NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"duration_ms" integer NOT NULL,
	"ok" boolean NOT NULL,
	"timed_out" boolean NOT NULL,
	"pages" integer
);
--> statement-breakpoint
ALTER TABLE "compiles" ADD CONSTRAINT "compiles_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "compiles" ADD CONSTRAINT "compiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "compiles_started_idx" ON "compiles" USING btree ("started_at");