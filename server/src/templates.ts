import { randomBytes, randomUUID } from "node:crypto";
import { copyFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { Hono } from "hono";
import { and, eq, sql } from "drizzle-orm";
import * as Y from "yjs";
import type { Identity, User } from "./auth.ts";
import { projectFiles } from "./collab.ts";
import { db } from "./db/index.ts";
import { documents, projectMembers, projects, templates } from "./db/schema.ts";
import { blobPath, projectDir, templateBlobPath, templateDir } from "./files.ts";
import { roleIn } from "./projects.ts";
import { diskLow, fullMessage, MAX_PROJECTS, projectsMessage, QUOTA, quotaMessage, storageUsed } from "./storage.ts";

type Env = { Variables: { identity: Identity; user: User } };
const info = { token: templates.token, updatedAt: templates.updatedAt, uses: templates.uses };

// A frozen copy of the project's files: a new Yjs document (text copied, uploads by hash) and the uploads' bytes
async function snapshot(projectId: string) {
  const doc = new Y.Doc();
  const files = doc.getMap<Y.Text | { blob: string; size: number }>("files");
  const blobs = new Map<string, Buffer>();
  for (const [path, file] of await projectFiles(projectId)) {
    if (file instanceof Y.Text) files.set(path, new Y.Text(file.toString()));
    else if (/^[0-9a-f]{64}$/.test(file?.blob)) {
      const data = blobs.get(file.blob) ?? (await readFile(blobPath(projectId, file.blob)).catch(() => null));
      if (!data) continue;
      blobs.set(file.blob, data);
      files.set(path, { blob: file.blob, size: data.length });
    }
  }
  const state = Y.encodeStateAsUpdate(doc);
  let bytes = state.length;
  for (const data of blobs.values()) bytes += data.length;
  return { state, blobs, bytes };
}

// /api/projects/:id/template: the owner's template link for this project
export const projectTemplateApi = new Hono<Env>()
  .get("/:id/template", async (c) => {
    const id = c.req.param("id");
    const mine = await roleIn(id, c.get("user").id);
    if (!mine) return c.json({ error: "not found" }, 404);
    if (mine !== "owner") return c.json({ error: "only the owner manages the template" }, 403);
    const [row] = await db.select(info).from(templates).where(eq(templates.projectId, id));
    return c.json(row ?? null);
  })
  // Makes the template, or replaces its snapshot with the project as it is now (the link stays)
  .post("/:id/template", async (c) => {
    const id = c.req.param("id");
    const user = c.get("user");
    const mine = await roleIn(id, user.id);
    if (!mine) return c.json({ error: "not found" }, 404);
    if (mine !== "owner") return c.json({ error: "only the owner manages the template" }, 403);
    if (await diskLow()) return c.json({ error: fullMessage }, 507);
    const [p] = await db.select().from(projects).where(eq(projects.id, id));
    const [old] = await db.select({ bytes: templates.bytes }).from(templates).where(eq(templates.projectId, id));
    const snap = await snapshot(id);
    if ((await storageUsed(user.id)) - Number(old?.bytes ?? 0) + snap.bytes > QUOTA) return c.json({ error: quotaMessage }, 403);
    await rm(templateDir(id), { recursive: true, force: true });
    await mkdir(templateDir(id), { recursive: true });
    for (const [blob, data] of snap.blobs) await writeFile(templateBlobPath(id, blob), data);
    const values = { name: p.name, type: p.type, engine: p.engine, mainFile: p.mainFile, state: snap.state, bytes: snap.bytes };
    const [row] = await db
      .insert(templates)
      .values({ projectId: id, token: randomBytes(16).toString("base64url"), ...values })
      .onConflictDoUpdate({ target: templates.projectId, set: { ...values, updatedAt: sql`now()` } })
      .returning(info);
    return c.json(row);
  })
  .delete("/:id/template", async (c) => {
    const id = c.req.param("id");
    const mine = await roleIn(id, c.get("user").id);
    if (!mine) return c.json({ error: "not found" }, 404);
    if (mine !== "owner") return c.json({ error: "only the owner manages the template" }, 403);
    await db.delete(templates).where(eq(templates.projectId, id));
    await rm(templateDir(id), { recursive: true, force: true });
    return c.body(null, 204);
  });

// /api/templates/:token/use: a new project on my account, a copy of the template
export const templatesApi = new Hono<Env>().post("/:token/use", async (c) => {
  const [t] = await db.select().from(templates).where(eq(templates.token, c.req.param("token")));
  if (!t) return c.json({ error: "This template link doesn't work anymore. Ask for a new one." }, 404);
  const user = c.get("user");
  const [{ owned }] = await db.select({ owned: sql<number>`count(*)::int` }).from(projectMembers)
    .where(and(eq(projectMembers.userId, user.id), eq(projectMembers.role, "owner")));
  if (owned >= MAX_PROJECTS) return c.json({ error: projectsMessage }, 403);
  if (await diskLow()) return c.json({ error: fullMessage }, 507);
  if ((await storageUsed(user.id)) + Number(t.bytes) > QUOTA) return c.json({ error: quotaMessage }, 403);

  const id = randomUUID();
  const doc = new Y.Doc();
  Y.applyUpdate(doc, t.state);
  try {
    for (const file of doc.getMap<Y.Text | { blob: string }>("files").values()) {
      if (file instanceof Y.Text) continue;
      await mkdir(dirname(blobPath(id, file.blob)), { recursive: true });
      await copyFile(templateBlobPath(t.projectId, file.blob), blobPath(id, file.blob));
    }
    await db.transaction(async (tx) => {
      await tx.insert(projects).values({ id, name: t.name, type: t.type, engine: t.engine, mainFile: t.mainFile });
      await tx.insert(projectMembers).values({ projectId: id, userId: user.id, role: "owner" });
      await tx.insert(documents).values({ projectId: id, state: t.state });
    });
  } catch (e) {
    await rm(projectDir(id), { recursive: true, force: true });
    throw e;
  }
  await db.update(templates).set({ uses: sql`${templates.uses} + 1` }).where(eq(templates.projectId, t.projectId));
  return c.json({ projectId: id });
});
