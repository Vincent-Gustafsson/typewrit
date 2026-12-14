import { createHash } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { and, desc, eq, sql } from "drizzle-orm";
import type { Identity, User } from "./auth.ts";
import { FIRST_FILE, storeSample, tellProject } from "./collab.ts";
import { db } from "./db/index.ts";
import { PROJECT_TYPES, projectMembers, projects, type ProjectType } from "./db/schema.ts";
import { blobPath, pdfPath, projectDir, safePath } from "./files.ts";

export const projectsApi = new Hono<{ Variables: { identity: Identity; user: User } }>();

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

export async function roleIn(projectId: string, userId: string) {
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
  const [{ owned }] = await db.select({ owned: sql<number>`count(*)::int` }).from(projectMembers)
    .where(and(eq(projectMembers.userId, user.id), eq(projectMembers.role, "owner")));
  const p = await db.transaction(async (tx) => {
    const [p] = await tx
      .insert(projects)
      .values({ name, type, engine: type === "latex" ? "pdflatex" : null, mainFile: type === "markdown" ? null : FIRST_FILE[type] })
      .returning();
    await tx.insert(projectMembers).values({ projectId: p.id, userId: user.id, role: "owner" });
    return p;
  });
  if (!owned) await storeSample(p.id, type);
  const { id, engine, mainFile, updatedAt } = p;
  return c.json({ id, name, type, engine, mainFile, updatedAt, role: "owner", owner: user.name, members: 1 }, 201);
});

// { name } and/or { mainFile }
projectsApi.patch("/:id", async (c) => {
  const id = c.req.param("id");
  const role = await roleIn(id, c.get("user").id);
  if (!role) return c.json({ error: "not found" }, 404);
  if (role === "viewer") return c.json({ error: "you can only view this project" }, 403);
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const set: { name?: string; mainFile?: string } = {};
  if (body.name !== undefined) {
    const name = nameOf(body.name);
    if (!name) return c.json({ error: "name must be 1 to 100 characters" }, 400);
    set.name = name;
  }
  if (body.mainFile !== undefined) {
    const [{ type }] = await db.select({ type: projects.type }).from(projects).where(eq(projects.id, id));
    if (type === "markdown") return c.json({ error: "Markdown projects have no main file" }, 400);
    const file = typeof body.mainFile === "string" ? safePath(body.mainFile) : null;
    if (!file || file.length > 200) return c.json({ error: "not a valid file path" }, 400);
    set.mainFile = file;
  }
  if (!set.name && !set.mainFile) return c.json({ error: "nothing to change" }, 400);
  const [p] = await db.update(projects).set({ ...set, updatedAt: sql`now()` }).where(eq(projects.id, id)).returning();
  tellProject(id, { type: "project" });
  return c.json({ id, name: p.name, type: p.type, engine: p.engine, mainFile: p.mainFile, updatedAt: p.updatedAt, role });
});

projectsApi.delete("/:id", async (c) => {
  const id = c.req.param("id");
  const role = await roleIn(id, c.get("user").id);
  if (!role) return c.json({ error: "not found" }, 404);
  if (role !== "owner") return c.json({ error: "only the owner can delete a project" }, 403);
  await db.delete(projects).where(eq(projects.id, id));
  await rm(projectDir(id), { recursive: true, force: true });
  return c.body(null, 204);
});

const MAX_UPLOAD = 20 * 1024 * 1024;
projectsApi.post(
  "/:id/blobs",
  bodyLimit({ maxSize: MAX_UPLOAD, onError: (c) => c.json({ error: "files can be at most 20 MB" }, 413) }),
  async (c) => {
    const id = c.req.param("id");
    const role = await roleIn(id, c.get("user").id);
    if (!role) return c.json({ error: "not found" }, 404);
    if (role === "viewer") return c.json({ error: "you can only view this project" }, 403);
    const data = new Uint8Array(await c.req.arrayBuffer());
    const blob = createHash("sha256").update(data).digest("hex");
    await mkdir(dirname(blobPath(id, blob)), { recursive: true });
    await writeFile(blobPath(id, blob), data);
    return c.json({ blob, size: data.length }, 201);
  },
);

projectsApi.get("/:id/pdf", async (c) => {
  const id = c.req.param("id");
  if (!(await roleIn(id, c.get("user").id))) return c.json({ error: "not found" }, 404);
  const pdf = await readFile(pdfPath(id)).catch(() => null);
  if (!pdf) return c.json({ error: "not compiled yet" }, 404);
  return c.body(pdf, 200, { "Content-Type": "application/pdf", "Cache-Control": "no-store" });
});

projectsApi.get("/:id/blobs/:blob", async (c) => {
  const { id, blob } = c.req.param();
  if (!/^[0-9a-f]{64}$/.test(blob) || !(await roleIn(id, c.get("user").id))) return c.json({ error: "not found" }, 404);
  const data = await readFile(blobPath(id, blob)).catch(() => null);
  if (!data) return c.json({ error: "not found" }, 404);
  return c.body(data, 200, { "Content-Type": "application/octet-stream", "Cache-Control": "private, max-age=31536000, immutable" });
});
