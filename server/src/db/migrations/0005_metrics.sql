CREATE TABLE "country_seen" (
	"period" text NOT NULL,
	"start" date NOT NULL,
	"country" text NOT NULL,
	"hash" "bytea" NOT NULL,
	CONSTRAINT "country_seen_period_start_country_hash_pk" PRIMARY KEY("period","start","country","hash")
);
--> statement-breakpoint
CREATE TABLE "daily_stats" (
	"day" date PRIMARY KEY NOT NULL,
	"users_total" integer,
	"new_users" integer,
	"active_users" integer,
	"editors" integer,
	"sessions" integer,
	"session_minutes_total" double precision,
	"session_minutes_p50" double precision,
	"session_minutes_p95" double precision,
	"projects_edited" integer,
	"projects_collaborative" integer,
	"projects_total" integer,
	"projects_latex" integer,
	"projects_typst" integer,
	"projects_markdown" integer,
	"projects_created" integer,
	"compiles" integer,
	"compiles_failed" integer,
	"compiles_timed_out" integer,
	"compiles_recompile" integer,
	"compile_ms_p50" double precision,
	"compile_ms_p95" double precision,
	"compile_ms_max" integer,
	"compile_pages_p50" double precision,
	"events" integer,
	"rolled_up_at" timestamp with time zone,
	"database_bytes" bigint,
	"files_bytes" bigint,
	"volume_bytes" bigint,
	"volume_free_bytes" bigint
);
--> statement-breakpoint
CREATE TABLE "events" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"props" jsonb,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "metric_salts" (
	"period" text PRIMARY KEY NOT NULL,
	"salt" "bytea" NOT NULL,
	"ends_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "signup_countries" (
	"month" date NOT NULL,
	"country" text NOT NULL,
	"count" integer NOT NULL,
	CONSTRAINT "signup_countries_month_country_pk" PRIMARY KEY("month","country")
);
--> statement-breakpoint
CREATE TABLE "storage_samples" (
	"day" date NOT NULL,
	"project_id" uuid NOT NULL,
	"document_bytes" bigint NOT NULL,
	"blob_bytes" bigint NOT NULL,
	"disk_bytes" bigint NOT NULL,
	"files" integer NOT NULL,
	CONSTRAINT "storage_samples_day_project_id_pk" PRIMARY KEY("day","project_id")
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "last_active_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "events_at_idx" ON "events" USING btree ("at");