import { sql } from "drizzle-orm";
import { type AnyPgColumn, bigint, bigserial, boolean, check, customType, date, doublePrecision, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

const bytea = customType<{ data: Uint8Array; driverData: Uint8Array }>({ dataType: () => "bytea" });

export const users = pgTable("users", {
  id: text("id").primaryKey(), // Keycloak sub
  name: text("name").notNull(),
  email: text("email"),
  tosVersion: integer("tos_version").notNull(),
  tosAcceptedAt: timestamp("tos_accepted_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  lastActiveAt: timestamp("last_active_at", { withTimezone: true }), // updated at most once a day
  blockedAt: timestamp("blocked_at", { withTimezone: true }), // by an admin: no API, no editor
  tipsSeenAt: timestamp("tips_seen_at", { withTimezone: true }), // the editor tips, finished or skipped
});

// A login: the browser holds a random cookie, the row its hash and Keycloak's refresh token
export const sessions = pgTable(
  "sessions",
  {
    id: text("id").primaryKey(), // sha256 of the cookie, base64url
    userId: text("user_id").notNull(), // Keycloak sub; no foreign key, sign-up comes later
    refreshToken: text("refresh_token").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    refreshedAt: timestamp("refreshed_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

export const PROJECT_TYPES =["latex", "typst", "markdown"] as const;
export type ProjectType = (typeof PROJECT_TYPES)[number];

export const projects = pgTable(
  "projects",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    type: text("type", { enum: PROJECT_TYPES }).notNull(),
    engine: text("engine", { enum: ["pdflatex", "xelatex", "lualatex"] }), // LaTeX only
    mainFile: text("main_file"), // not for Markdown
    thumbAt: timestamp("thumb_at", { withTimezone: true }), // when the project's thumbnail was last made; null = none yet
    excerpt: text("excerpt"), // Markdown: the start of the text, drawn as the thumbnail
    templateOf: uuid("template_of").references((): AnyPgColumn => projects.id, { onDelete: "set null" }), // the template (its source project) this is a copy of; a template's uses = copies that still exist
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("projects_type_check", sql`${t.type} IN ('latex', 'typst', 'markdown')`),
    check(
      "projects_engine_check",
      sql`(${t.type} = 'latex' AND ${t.engine} IN ('pdflatex', 'xelatex', 'lualatex')) OR (${t.type} <> 'latex' AND ${t.engine} IS NULL)`,
    ),
    check("projects_main_file_check", sql`(${t.type} = 'markdown') = (${t.mainFile} IS NULL)`),
    index("projects_template_of_idx").on(t.templateOf),
  ],
);

export const ROLES = ["owner", "editor", "viewer"] as const;
export type Role = (typeof ROLES)[number];

export const projectMembers = pgTable(
  "project_members",
  {
    projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    role: text("role", { enum: ROLES }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    editRequestedAt: timestamp("edit_requested_at", { withTimezone: true }), // a viewer asked the owner for edit access
  },
  (t) => [
    primaryKey({ columns: [t.projectId, t.userId] }),
    index("project_members_user_idx").on(t.userId),
    check("project_members_role_check", sql`${t.role} IN ('owner', 'editor', 'viewer')`),
  ],
);

// Invite links: one shared link per project and role; anyone signed in who opens it joins with that role
export const projectInvites = pgTable(
  "project_invites",
  {
    token: text("token").primaryKey(),
    projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
    role: text("role", { enum: ["editor", "viewer"] }).notNull(),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("project_invites_project_role_idx").on(t.projectId, t.role),
    check("project_invites_role_check", sql`${t.role} IN ('editor', 'viewer')`),
  ],
);

// A project's template: a frozen snapshot of its files, openable by anyone with the link (one per project, same token after an update)
export const templates = pgTable("templates", {
  projectId: uuid("project_id").primaryKey().references(() => projects.id, { onDelete: "cascade" }),
  token: text("token").notNull().unique(),
  name: text("name").notNull(),
  type: text("type", { enum: PROJECT_TYPES }).notNull(),
  engine: text("engine", { enum: ["pdflatex", "xelatex", "lualatex"] }),
  mainFile: text("main_file"),
  state: bytea("state").notNull(), // the Yjs document; uploads are in PROJECTS_DIR/.templates/<project id>/<sha256>
  bytes: bigint("bytes", { mode: "number" }).notNull(), // state + uploads: counted in the owner's quota
  listing: text("listing", { enum: ["none", "named", "anonymous"] }).notNull().default("none"), // in the library: with the owner's name (looked up live), or without
  listedAt: timestamp("listed_at", { withTimezone: true }),
  hasThumb: boolean("has_thumb").notNull().default(false), // the project's thumbnail at snapshot time, in the template folder
  excerpt: text("excerpt"), // Markdown: the start of the text, as the project's excerpt
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// Reports about listed templates: what and when, never who
export const templateReports = pgTable("template_reports", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  reason: text("reason").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("template_reports_project_idx").on(t.projectId)]);

// The project's files as one Yjs document (Y.Map "files": path -> Y.Text | { blob, size })
export const documents = pgTable("documents", {
  projectId: uuid("project_id").primaryKey().references(() => projects.id, { onDelete: "cascade" }),
  state: bytea("state").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// A project's comments: a second Yjs document (documentName "<project id>:comments"), so viewers can write
// to it while the project's text stays read-only for them
export const commentDocs = pgTable("comment_docs", {
  projectId: uuid("project_id").primaryKey().references(() => projects.id, { onDelete: "cascade" }),
  state: bytea("state").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// Metrics: one row per editor connection
export const presence = pgTable(
  "presence",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
    connectedAt: timestamp("connected_at", { withTimezone: true }).notNull().defaultNow(),
    disconnectedAt: timestamp("disconnected_at", { withTimezone: true }),
  },
  (t) => [index("presence_connected_idx").on(t.connectedAt)],
);

// Metrics: one row per server compile (LaTeX)
export const compiles = pgTable(
  "compiles",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
    userId: text("user_id").references(() => users.id, { onDelete: "cascade" }), // whose edit or Recompile started it
    reason: text("reason", { enum: ["edit", "open", "recompile"] }).notNull(),
    engine: text("engine").notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    durationMs: integer("duration_ms").notNull(),
    ok: boolean("ok").notNull(),
    timedOut: boolean("timed_out").notNull(),
    pages: integer("pages"),
  },
  (t) => [index("compiles_started_idx").on(t.startedAt)],
);

// Metrics: feature usage, sent by the browser in batches
export const events = pgTable(
  "events",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    props: jsonb("props"),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("events_at_idx").on(t.at)],
);

// Metrics: one salt per period ("day:2026-12-14", "week:2026-12-14" (its Monday), "month:2026-12-01"), deleted when the period ends
export const metricSalts = pgTable("metric_salts", {
  period: text("period").primaryKey(),
  salt: bytea("salt").notNull(),
  endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
});

// Metrics: active users per country and period, as hash(user id + the period's salt): anonymous once the salt is gone
export const countrySeen = pgTable(
  "country_seen",
  {
    period: text("period", { enum: ["day", "week", "month"] }).notNull(),
    start: date("start").notNull(),
    country: text("country").notNull(), // ISO 3166 code from Cloudflare, "XX" when unknown
    hash: bytea("hash").notNull(),
  },
  (t) => [primaryKey({ columns: [t.period, t.start, t.country, t.hash] })],
);

// Metrics: sign-ups per country and month (users have no country)
export const signupCountries = pgTable(
  "signup_countries",
  {
    month: date("month").notNull(),
    country: text("country").notNull(),
    count: integer("count").notNull(),
  },
  (t) => [primaryKey({ columns: [t.month, t.country] })],
);

// Metrics: nightly size of each project (no foreign key: the history outlives the project)
export const storageSamples = pgTable(
  "storage_samples",
  {
    day: date("day").notNull(),
    projectId: uuid("project_id").notNull(),
    documentBytes: bigint("document_bytes", { mode: "number" }).notNull(),
    blobBytes: bigint("blob_bytes", { mode: "number" }).notNull(),
    diskBytes: bigint("disk_bytes", { mode: "number" }).notNull(), // its whole folder: uploads and LaTeX builds
    files: integer("files").notNull(),
  },
  (t) => [primaryKey({ columns: [t.day, t.projectId] })],
);

// Metrics: one row per day (METRICS_TIMEZONE), no user ids, kept forever. Activity columns are filled once the day
// has ended (rolledUpAt), storage columns by that day's sample.
export const dailyStats = pgTable("daily_stats", {
  day: date("day").primaryKey(),
  usersTotal: integer("users_total"),
  newUsers: integer("new_users"),
  activeUsers: integer("active_users"), // from country_seen; null before it existed
  editors: integer("editors"), // distinct users with an editor open
  sessions: integer("sessions"),
  sessionMinutesTotal: doublePrecision("session_minutes_total"),
  sessionMinutesP50: doublePrecision("session_minutes_p50"),
  sessionMinutesP95: doublePrecision("session_minutes_p95"),
  projectsEdited: integer("projects_edited"),
  projectsCollaborative: integer("projects_collaborative"), // two or more people that day
  projectsTotal: integer("projects_total"),
  projectsLatex: integer("projects_latex"),
  projectsTypst: integer("projects_typst"),
  projectsMarkdown: integer("projects_markdown"),
  projectsCreated: integer("projects_created"),
  compiles: integer("compiles"),
  compilesFailed: integer("compiles_failed"),
  compilesTimedOut: integer("compiles_timed_out"),
  compilesRecompile: integer("compiles_recompile"),
  compileMsP50: doublePrecision("compile_ms_p50"),
  compileMsP95: doublePrecision("compile_ms_p95"),
  compileMsMax: integer("compile_ms_max"),
  compilePagesP50: doublePrecision("compile_pages_p50"),
  events: integer("events"),
  rolledUpAt: timestamp("rolled_up_at", { withTimezone: true }),
  databaseBytes: bigint("database_bytes", { mode: "number" }),
  filesBytes: bigint("files_bytes", { mode: "number" }), // PROJECTS_DIR, cache included
  volumeBytes: bigint("volume_bytes", { mode: "number" }),
  volumeFreeBytes: bigint("volume_free_bytes", { mode: "number" }),
});

// The guest demo's LaTeX compiles per day (METRICS_TIMEZONE): no addresses, no documents, kept forever
export const demoStats = pgTable("demo_stats", {
  day: date("day").primaryKey(),
  compiles: integer("compiles").notNull().default(0),
  failed: integer("failed").notNull().default(0),
  limited: integer("limited").notNull().default(0), // refused by a limit
});
