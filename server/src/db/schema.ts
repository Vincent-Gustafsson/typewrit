import { sql } from "drizzle-orm";
import { bigserial, boolean, check, customType, index, integer, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";

const bytea = customType<{ data: Uint8Array; driverData: Uint8Array }>({ dataType: () => "bytea" });

export const users = pgTable("users", {
  id: text("id").primaryKey(), // Keycloak sub
  name: text("name").notNull(),
  email: text("email"),
  tosVersion: integer("tos_version").notNull(),
  tosAcceptedAt: timestamp("tos_accepted_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const PROJECT_TYPES = ["latex", "typst", "markdown"] as const;
export type ProjectType = (typeof PROJECT_TYPES)[number];

export const projects = pgTable(
  "projects",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    type: text("type", { enum: PROJECT_TYPES }).notNull(),
    engine: text("engine", { enum: ["pdflatex", "xelatex", "lualatex"] }), // LaTeX only
    mainFile: text("main_file").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("projects_type_check", sql`${t.type} IN ('latex', 'typst', 'markdown')`),
    check(
      "projects_engine_check",
      sql`(${t.type} = 'latex' AND ${t.engine} IN ('pdflatex', 'xelatex', 'lualatex')) OR (${t.type} <> 'latex' AND ${t.engine} IS NULL)`,
    ),
  ],
);

export const projectMembers = pgTable(
  "project_members",
  {
    projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    role: text("role", { enum: ["owner", "editor"] }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.projectId, t.userId] }),
    index("project_members_user_idx").on(t.userId),
    check("project_members_role_check", sql`${t.role} IN ('owner', 'editor')`),
  ],
);

// The project's files as one Yjs document (Y.Map "files": path -> Y.Text | { blob, size })
export const documents = pgTable("documents", {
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
