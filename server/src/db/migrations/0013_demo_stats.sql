CREATE TABLE "demo_stats" (
	"day" date PRIMARY KEY NOT NULL,
	"compiles" integer DEFAULT 0 NOT NULL,
	"failed" integer DEFAULT 0 NOT NULL,
	"limited" integer DEFAULT 0 NOT NULL
);
