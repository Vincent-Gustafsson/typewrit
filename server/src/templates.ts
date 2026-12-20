import { randomBytes, randomUUID } from "node:crypto";
import { copyFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { Hono } from "hono";
import { and, desc, eq, ilike, ne, or, sql } from "drizzle-orm";
import * as Y from "yjs";
import type { Identity, User } from "./auth.ts";
import { projectFiles } from "./collab.ts";
import { db } from "./db/index.ts";
import { documents, projectMembers, projects, templateReports, templates, users } from "./db/schema.ts";
import { blobPath, projectDir, templateBlobPath, templateDir, templateThumbPath, thumbPath } from "./files.ts";
import { isCompiling } from "./compile.ts";
import { roleIn } from "./projects.ts";
import { thumbnailNow } from "./thumbs.ts";
import { log } from "./telemetry.ts";
import { diskLow, fullMessage, MAX_PROJECTS, projectsMessage, QUOTA, quotaMessage, storageUsed } from "./storage.ts";

type Env = { Variables: { identity: Identity; user: User } };
// Uses = the copies that still exist (deleting or discarding a copy lowers it)
const usesOf = sql<number>`(select count(*)::int from projects c where c.template_of = ${templates.projectId})`;
const info = { token: templates.token, updatedAt: templates.updatedAt, uses: usesOf, listing: templates.listing };
const MAX_LISTED = 5; // listed templates per owner
const LISTINGS = ["none", "named", "anonymous"] as const;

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
  const thumb = await readFile(thumbPath(projectId)).catch(() => null);
  let bytes = state.length + (thumb?.length ?? 0);
  for (const data of blobs.values()) bytes += data.length;
  return { state, blobs, thumb, bytes };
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
    // The picture is copied too: let a compile that is running finish, and make a thumbnail that is waiting its turn
    for (let i = 0; i < 100 && isCompiling(id); i++) await new Promise((r) => setTimeout(r, 200));
    await thumbnailNow(id).catch(() => {});
    const [p] = await db.select().from(projects).where(eq(projects.id, id));
    const [old] = await db.select({ bytes: templates.bytes }).from(templates).where(eq(templates.projectId, id));
    const snap = await snapshot(id);
    if ((await storageUsed(user.id)) - Number(old?.bytes ?? 0) + snap.bytes > QUOTA) return c.json({ error: quotaMessage }, 403);
    await rm(templateDir(id), { recursive: true, force: true });
    await mkdir(templateDir(id), { recursive: true });
    for (const [blob, data] of snap.blobs) await writeFile(templateBlobPath(id, blob), data);
    if (snap.thumb) await writeFile(templateThumbPath(id), snap.thumb);
    const values = { name: p.name, type: p.type, engine: p.engine, mainFile: p.mainFile, state: snap.state, bytes: snap.bytes, hasThumb: !!snap.thumb, excerpt: p.excerpt };
    const [row] = await db
      .insert(templates)
      .values({ projectId: id, token: randomBytes(16).toString("base64url"), ...values })
      .onConflictDoUpdate({ target: templates.projectId, set: { ...values, updatedAt: sql`now()` } })
      .returning(info);
    return c.json(row);
  })
  // { listing }: link only (none), in the library with the owner's name (named), or without (anonymous)
  .put("/:id/template/listing", async (c) => {
    const id = c.req.param("id");
    const user = c.get("user");
    const mine = await roleIn(id, user.id);
    if (!mine) return c.json({ error: "not found" }, 404);
    if (mine !== "owner") return c.json({ error: "only the owner manages the template" }, 403);
    const { listing } = (await c.req.json().catch(() => ({}))) as { listing?: unknown };
    if (!LISTINGS.includes(listing as (typeof LISTINGS)[number])) return c.json({ error: "listing must be none, named or anonymous" }, 400);
    const [t] = await db.select({ listing: templates.listing }).from(templates).where(eq(templates.projectId, id));
    if (!t) return c.json({ error: "make the template link first" }, 400);
    if (listing !== "none" && t.listing === "none") {
      const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(templates)
        .innerJoin(projectMembers, and(eq(projectMembers.projectId, templates.projectId), eq(projectMembers.role, "owner")))
        .where(and(eq(projectMembers.userId, user.id), ne(templates.listing, "none")));
      if (n >= MAX_LISTED) return c.json({ error: `You can list up to ${MAX_LISTED} templates in the library. Take one out first.` }, 403);
    }
    const listedAt = listing === "none" ? null : t.listing === "none" ? sql`now()` : templates.listedAt;
    const [row] = await db.update(templates).set({ listing: listing as (typeof LISTINGS)[number], listedAt }).where(eq(templates.projectId, id)).returning(info);
    if (listing === "none") await db.delete(templateReports).where(eq(templateReports.projectId, id)); // out of the library: its reports are settled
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

const reports = new Map<string, number[]>(); // reporter -> times, in memory only, to stop floods
const reportAllowed = (userId: string) => {
  const recent = (reports.get(userId) ?? []).filter((t) => Date.now() - t < 3_600_000);
  if (recent.length >= 10) return false;
  reports.set(userId, [...recent, Date.now()]);
  return true;
};
const reportedBy = new Map<string, number>(); // reporter|template -> time, in memory only: one report per person and template per day
const alreadyReported = (userId: string, projectId: string) => {
  const key = `${userId}|${projectId}`;
  const seen = reportedBy.get(key);
  if (seen && Date.now() - seen < 86_400_000) return true;
  reportedBy.set(key, Date.now());
  return false;
};
const escapeLike = (s: string) => s.replace(/[\\%_]/g, "\\$&");

// /api/templates: my templates and the library (everyone else's listed ones), and using a template
export const templatesApi = new Hono<Env>()
  // ?q= (name), ?type=, ?sort=uses|new, ?scope=mine|library (only that half is filled)  ->  { mine, library }
  .get("/", async (c) => {
    const me = c.get("user").id;
    const q = (c.req.query("q") ?? "").trim().slice(0, 100);
    const type = c.req.query("type");
    const scope = c.req.query("scope");
    const where = [or(eq(projectMembers.userId, me), ne(templates.listing, "none"))!];
    if (scope === "mine") where.push(eq(projectMembers.userId, me));
    if (scope === "library") where.push(ne(projectMembers.userId, me), ne(templates.listing, "none"));
    if (q) where.push(ilike(templates.name, `%${escapeLike(q)}%`));
    if (type === "latex" || type === "typst" || type === "markdown") where.push(eq(templates.type, type));
    const rows = await db
      .select({
        token: templates.token, name: templates.name, type: templates.type, uses: usesOf, updatedAt: templates.updatedAt,
        hasThumb: templates.hasThumb, excerpt: sql<string | null>`left(${templates.excerpt}, 600)`,
        author: sql<string | null>`case when ${templates.listing} = 'named' then ${users.name} end`,
        projectId: templates.projectId, listing: templates.listing, ownerId: projectMembers.userId,
      })
      .from(templates)
      .innerJoin(projectMembers, and(eq(projectMembers.projectId, templates.projectId), eq(projectMembers.role, "owner")))
      .innerJoin(users, eq(users.id, projectMembers.userId))
      .where(and(...where))
      .orderBy(c.req.query("sort") === "new" ? desc(sql`coalesce(${templates.listedAt}, ${templates.createdAt})`) : desc(usesOf), desc(templates.updatedAt))
      .limit(200);
    // Mine come with what the owner needs (project, listing); the others without any id
    const mine = rows.filter((r) => r.ownerId === me).map(({ ownerId, author, ...r }) => r);
    const library = rows.filter((r) => r.ownerId !== me).slice(0, 60).map(({ ownerId, projectId, listing, ...r }) => r);
    return c.json({ mine, library });
  })
  .get("/:token/thumbnail", async (c) => {
    const [t] = await db.select({ id: templates.projectId, has: templates.hasThumb }).from(templates).where(eq(templates.token, c.req.param("token")));
    const png = t?.has ? await readFile(templateThumbPath(t.id)).catch(() => null) : null;
    if (!png) return c.json({ error: "not found" }, 404);
    return c.body(new Uint8Array(png), 200, { "Content-Type": "image/png", "Cache-Control": "private, max-age=31536000, immutable" });
  })
  // { reason }: for listed templates; keeps what and when, not who
  .post("/:token/report", async (c) => {
    const [t] = await db.select({ id: templates.projectId }).from(templates)
      .where(and(eq(templates.token, c.req.param("token")), ne(templates.listing, "none")));
    if (!t) return c.json({ error: "not found" }, 404);
    if ((await roleIn(t.id, c.get("user").id)) === "owner") return c.json({ error: "That's your own template." }, 403);
    const { reason } = (await c.req.json().catch(() => ({}))) as { reason?: unknown };
    const text = typeof reason === "string" ? reason.trim() : "";
    if (!text || text.length > 500) return c.json({ error: "Say what is wrong, in 500 characters or fewer." }, 400);
    if (!reportAllowed(c.get("user").id)) return c.json({ error: "You have sent a lot of reports. Try again later." }, 429);
    if (alreadyReported(c.get("user").id, t.id)) return c.body(null, 204);
    await db.insert(templateReports).values({ projectId: t.id, reason: text });
    log.warn("template reported");
    return c.body(null, 204);
  })
  .post("/:token/use", async (c) => {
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
      await tx.insert(projects).values({ id, name: t.name, type: t.type, engine: t.engine, mainFile: t.mainFile, templateOf: t.projectId });
      await tx.insert(projectMembers).values({ projectId: id, userId: user.id, role: "owner" });
      await tx.insert(documents).values({ projectId: id, state: t.state });
    });
  } catch (e) {
    await rm(projectDir(id), { recursive: true, force: true });
    throw e;
  }
  return c.json({ projectId: id });
});
