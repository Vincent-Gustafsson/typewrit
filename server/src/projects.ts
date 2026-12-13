import { Hono } from "hono";
import { and, desc, eq, sql } from "drizzle-orm";
import type { Identity, User } from "./auth.ts";
import { db } from "./db/index.ts";
import { PROJECT_TYPES, projectMembers, projects, type ProjectType } from "./db/schema.ts";

export const projectsApi = new Hono<{ Variables: { identity: Identity; user: User } }>();

const MAIN_FILE: Record<ProjectType, string> = { latex: "main.tex", typst: "main.typ", markdown: "main.md" };

const columns = {
  id: projects.id,
  name: projects.name,
  type: projects.type,
  engine: projects.engine,
  mainFile: projects.mainFile,
  updatedAt: projects.updatedAt,
  role: projectMembers.role,
};
const mine = (userId: string) => and(eq(projectMembers.projectId, projects.id), eq(projectMembers.userId, userId));
const isUuid = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);

function nameOf(value: unknown): string | null {
  const name = typeof value === "string" ? value.trim() : "";
  return name.length >= 1 && name.length <= 100 ? name : null;
}

async function roleIn(projectId: string, userId: string) {
  if (!isUuid(projectId)) return undefined;
  const [row] = await db
    .select({ role: projectMembers.role })
    .from(projectMembers)
    .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, userId)));
  return row?.role;
}

projectsApi.get("/", async (c) => {
  const rows = await db
    .select({
      ...columns,
      owner: sql<string>`(select u.name from project_members pm join users u on u.id = pm.user_id
        where pm.project_id = ${projects.id} and pm.role = 'owner' limit 1)`,
      members: sql<number>`(select count(*)::int from project_members pm where pm.project_id = ${projects.id})`,
    })
    .from(projects)
    .innerJoin(projectMembers, mine(c.get("user").id))
    .orderBy(desc(projects.updatedAt));
  return c.json(rows);
});

projectsApi.get("/:id", async (c) => {
  const id = c.req.param("id");
  if (!isUuid(id)) return c.json({ error: "not found" }, 404);
  const [row] = await db.select(columns).from(projects).innerJoin(projectMembers, mine(c.get("user").id)).where(eq(projects.id, id));
  return row ? c.json(row) : c.json({ error: "not found" }, 404);
});

projectsApi.post("/", async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const name = nameOf(body.name);
  if (!name) return c.json({ error: "name must be 1 to 100 characters" }, 400);
  const type = body.type as ProjectType;
  if (!PROJECT_TYPES.includes(type)) return c.json({ error: "type must be latex, typst or markdown" }, 400);
  const user = c.get("user");
  const p = await db.transaction(async (tx) => {
    const [p] = await tx
      .insert(projects)
      .values({ name, type, engine: type === "latex" ? "pdflatex" : null, mainFile: MAIN_FILE[type] })
      .returning();
    await tx.insert(projectMembers).values({ projectId: p.id, userId: user.id, role: "owner" });
    return p;
  });
  const { id, engine, mainFile, updatedAt } = p;
  return c.json({ id, name, type, engine, mainFile, updatedAt, role: "owner", owner: user.name, members: 1 }, 201);
});

projectsApi.patch("/:id", async (c) => {
  const id = c.req.param("id");
  const role = await roleIn(id, c.get("user").id);
  if (!role) return c.json({ error: "not found" }, 404);
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const name = nameOf(body.name);
  if (!name) return c.json({ error: "name must be 1 to 100 characters" }, 400);
  const [p] = await db.update(projects).set({ name, updatedAt: sql`now()` }).where(eq(projects.id, id)).returning();
  return c.json({ id, name: p.name, type: p.type, engine: p.engine, mainFile: p.mainFile, updatedAt: p.updatedAt, role });
});

projectsApi.delete("/:id", async (c) => {
  const id = c.req.param("id");
  const role = await roleIn(id, c.get("user").id);
  if (!role) return c.json({ error: "not found" }, 404);
  if (role !== "owner") return c.json({ error: "only the owner can delete a project" }, 403);
  await db.delete(projects).where(eq(projects.id, id));
  return c.body(null, 204);
});
