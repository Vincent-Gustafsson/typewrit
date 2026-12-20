import { createHash } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { and, desc, eq, sql } from "drizzle-orm";
import type { Identity, User } from "./auth.ts";
import { addFiles, FIRST_FILE, storeFiles, storeImported, storeSample, tellProject } from "./collab.ts";
import { db } from "./db/index.ts";
import { PROJECT_TYPES, projectMembers, projects, type ProjectType } from "./db/schema.ts";
import { blobPath, pdfPath, projectDir, safePath, templateDir, thumbPath } from "./files.ts";
import { diskLow, fullMessage, MAX_PROJECTS, ownerOf, projectsMessage, QUOTA, quotaMessage, storageUsed } from "./storage.ts";
import { sourceAt } from "./compile.ts";
import { storeThumbnail } from "./thumbs.ts";
import { classify, MAX_ZIP, unzip, ZipError } from "./unzip.ts";

export const projectsApi = new Hono<{ Variables: { identity: Identity; user: User } }>();

const columns = {
  id: projects.id,
  name: projects.name,
  type: projects.type,
  engine: projects.engine,
  mainFile: projects.mainFile,
  thumbAt: projects.thumbAt,
  excerpt: projects.excerpt,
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
  // The guest demo's document, carried over when someone logs in: text files only, small
  let texts: Record<string, string> | undefined;
  if (body.files !== undefined) {
    const raw = body.files as Record<string, unknown> | null;
    const entries = raw && typeof raw === "object" ? Object.entries(raw) : [];
    const paths = entries.map(([p]) => safePath(p));
    const ok = entries.length > 0 && entries.length <= 20 && paths.every((p) => p && p.length <= 200)
      && entries.every(([, t]) => typeof t === "string" && t.length <= 100_000) && entries.reduce((n, [, t]) => n + (t as string).length, 0) <= 200_000;
    if (!ok || (type !== "markdown" && !paths.includes(FIRST_FILE[type]))) return c.json({ error: "not a valid document" }, 400);
    texts = Object.fromEntries(entries.map(([, t], i) => [paths[i]!, t as string]));
  }
  const user = c.get("user");
  const [{ owned }] = await db.select({ owned: sql<number>`count(*)::int` }).from(projectMembers)
    .where(and(eq(projectMembers.userId, user.id), eq(projectMembers.role, "owner")));
  if (owned >= MAX_PROJECTS) return c.json({ error: projectsMessage }, 403);
  const p = await db.transaction(async (tx) => {
    const [p] = await tx
      .insert(projects)
      .values({ name, type, engine: type === "latex" ? "pdflatex" : null, mainFile: type === "markdown" ? null : FIRST_FILE[type] })
      .returning();
    await tx.insert(projectMembers).values({ projectId: p.id, userId: user.id, role: "owner" });
    return p;
  });
  if (texts) await storeFiles(p.id, texts);
  else if (!owned) await storeSample(p.id, type);
  const { id, engine, mainFile, updatedAt } = p;
  return c.json({ id, name, type, engine, mainFile, thumbAt: null, excerpt: null, updatedAt, role: "owner", owner: user.name, members: 1 }, 201);
});

// New project from a zip (a Overleaf export, a folder someone zipped): the body is the zip itself
let importing = 0;
projectsApi.post(
  "/import",
  bodyLimit({ maxSize: MAX_ZIP, onError: (c) => c.json({ error: "the zip can be at most 50 MB" }, 413) }),
  async (c) => {
    const user = c.get("user");
    if (await diskLow()) return c.json({ error: fullMessage }, 507);
    if (importing >= 2) return c.json({ error: "Busy importing other projects, try again in a moment." }, 503);
    importing++;
    try {
      const [{ owned }] = await db.select({ owned: sql<number>`count(*)::int` }).from(projectMembers)
        .where(and(eq(projectMembers.userId, user.id), eq(projectMembers.role, "owner")));
      if (owned >= MAX_PROJECTS) return c.json({ error: projectsMessage }, 403);
      let unpacked;
      try {
        unpacked = await unzip(Buffer.from(await c.req.arrayBuffer()));
      } catch (e) {
        if (e instanceof ZipError) return c.json({ error: e.message }, e.status);
        throw e;
      }
      const { files, skipped } = unpacked;
      const kind = classify(files);
      if (!kind) {
        const why = skipped.slice(0, 3).map((s) => `${s.path} (${s.reason})`).join(", ");
        return c.json({ error: `No .tex, .typ or .md file found in the zip.${why ? ` Skipped: ${why}.` : ""}` }, 400);
      }
      if ((await storageUsed(user.id)) + files.reduce((n, f) => n + f.data.length, 0) > QUOTA) return c.json({ error: quotaMessage }, 403);
      const name = nameOf(c.req.query("name")) ?? "Imported project";
      const p = await db.transaction(async (tx) => {
        const [p] = await tx.insert(projects).values({ name, type: kind.type, engine: kind.engine, mainFile: kind.mainFile }).returning();
        await tx.insert(projectMembers).values({ projectId: p.id, userId: user.id, role: "owner" });
        return p;
      });
      await storeImported(p.id, files);
      return c.json({
        id: p.id, name, type: p.type, engine: p.engine, mainFile: p.mainFile, thumbAt: null, excerpt: null, updatedAt: p.updatedAt,
        role: "owner", owner: user.name, members: 1, files: files.length, skipped,
      }, 201);
    } finally {
      importing--;
    }
  },
);

// A zip unpacked into an existing project, under ?folder= (a name clash answers 409 with the list until ?onExisting=skip|replace)
projectsApi.post(
  "/:id/import",
  bodyLimit({ maxSize: MAX_ZIP, onError: (c) => c.json({ error: "the zip can be at most 50 MB" }, 413) }),
  async (c) => {
    const id = c.req.param("id");
    const user = c.get("user");
    const role = await roleIn(id, user.id);
    if (!role) return c.json({ error: "not found" }, 404);
    if (role === "viewer") return c.json({ error: "you can only view this project" }, 403);
    const folderParam = c.req.query("folder") ?? "";
    const folder = folderParam ? safePath(folderParam.replace(/\/+$/, "")) : "";
    if (folder === null || folder.length > 150) return c.json({ error: "not a valid folder" }, 400);
    const onExisting = c.req.query("onExisting");
    if (onExisting !== undefined && onExisting !== "skip" && onExisting !== "replace") return c.json({ error: "onExisting must be skip or replace" }, 400);
    if (await diskLow()) return c.json({ error: fullMessage }, 507);
    if (importing >= 2) return c.json({ error: "Busy importing other projects, try again in a moment." }, 503);
    importing++;
    try {
      let unpacked;
      try {
        unpacked = await unzip(Buffer.from(await c.req.arrayBuffer()), false); // into a project the zip's folders stay as they are
      } catch (e) {
        if (e instanceof ZipError) return c.json({ error: e.message }, e.status);
        throw e;
      }
      const { files, skipped } = unpacked;
      if (!files.length) return c.json({ error: "There are no files to add in this zip." }, 400);
      const owner = await ownerOf(id);
      if (owner && (await storageUsed(owner)) + files.reduce((n, f) => n + f.data.length, 0) > QUOTA) return c.json({ error: quotaMessage }, 403);
      const result = await addFiles(id, user, files, folder, onExisting);
      if ("conflicts" in result) return c.json({ error: `${result.conflicts.length} file${result.conflicts.length === 1 ? " already exists" : "s already exist"}`, conflicts: result.conflicts }, 409);
      return c.json({ ...result, skipped }, 200);
    } finally {
      importing--;
    }
  },
);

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
  await rm(templateDir(id), { recursive: true, force: true });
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
    if (await diskLow()) return c.json({ error: fullMessage }, 507);
    const data = new Uint8Array(await c.req.arrayBuffer());
    // The owner's quota, whoever uploads
    const owner = await ownerOf(id);
    if (owner && (await storageUsed(owner)) + data.length > QUOTA) return c.json({ error: quotaMessage }, 403);
    const blob = createHash("sha256").update(data).digest("hex");
    await mkdir(dirname(blobPath(id, blob)), { recursive: true });
    await writeFile(blobPath(id, blob), data);
    return c.json({ blob, size: data.length }, 201);
  },
);

// Click-to-source: page, x and y (PDF points from the page's top left) -> the file and line TeX wrote there
const lastSource = new Map<string, number>();
projectsApi.get("/:id/source", async (c) => {
  const id = c.req.param("id");
  const user = c.get("user").id;
  if (!(await roleIn(id, user))) return c.json({ error: "not found" }, 404);
  const page = Number(c.req.query("page"));
  const x = Number(c.req.query("x"));
  const y = Number(c.req.query("y"));
  if (!Number.isInteger(page) || page < 1 || page > 10_000 || !Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x > 10_000 || y > 10_000)
    return c.json({ error: "bad position" }, 400);
  if (Date.now() - (lastSource.get(user) ?? 0) < 200) return c.json({ error: "too fast" }, 429);
  lastSource.set(user, Date.now());
  const at = await sourceAt(id, page, x, y);
  return at ? c.json(at) : c.json({ error: "no source for that spot" }, 404);
});

projectsApi.get("/:id/pdf", async (c) => {
  const id = c.req.param("id");
  if (!(await roleIn(id, c.get("user").id))) return c.json({ error: "not found" }, 404);
  const pdf = await readFile(pdfPath(id)).catch(() => null);
  if (!pdf) return c.json({ error: "not compiled yet" }, 404);
  return c.body(pdf, 200, { "Content-Type": "application/pdf", "Cache-Control": "no-store" });
});

// The same image for everyone in the project; the client's ?v=<thumbAt> changes when a new one is made
projectsApi.get("/:id/thumbnail", async (c) => {
  const id = c.req.param("id");
  if (!(await roleIn(id, c.get("user").id))) return c.json({ error: "not found" }, 404);
  const png = await readFile(thumbPath(id)).catch(() => null);
  if (!png) return c.json({ error: "no thumbnail yet" }, 404);
  return c.body(png, 200, { "Content-Type": "image/png", "Cache-Control": "private, max-age=31536000, immutable" });
});

// Typst: the browser draws page 1 and sends it (LaTeX thumbnails are made by the server, Markdown has an excerpt)
projectsApi.put(
  "/:id/thumbnail",
  bodyLimit({ maxSize: 100 * 1024, onError: (c) => c.json({ error: "thumbnails can be at most 100 KB" }, 413) }),
  async (c) => {
    const id = c.req.param("id");
    const role = await roleIn(id, c.get("user").id);
    if (!role) return c.json({ error: "not found" }, 404);
    if (role === "viewer") return c.json({ error: "you can only view this project" }, 403);
    const [project] = await db.select({ type: projects.type }).from(projects).where(eq(projects.id, id));
    if (project?.type !== "typst") return c.json({ error: "only Typst projects send their thumbnail" }, 400);
    const png = new Uint8Array(await c.req.arrayBuffer());
    if (png.length < 8 || ![0x89, 0x50, 0x4e, 0x47].every((b, i) => png[i] === b)) return c.json({ error: "not a PNG" }, 400);
    return (await storeThumbnail(id, png, c.req.query("now") === "1")) ? c.body(null, 204) : c.json({ error: "too soon" }, 429);
  },
);

// Markdown: the start of the text, drawn by the home page
const lastExcerpt = new Map<string, number>();
projectsApi.put("/:id/excerpt", async (c) => {
  const id = c.req.param("id");
  const role = await roleIn(id, c.get("user").id);
  if (!role) return c.json({ error: "not found" }, 404);
  if (role === "viewer") return c.json({ error: "you can only view this project" }, 403);
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  if (typeof body.text !== "string" || body.text.length > 1200) return c.json({ error: "text must be at most 1200 characters" }, 400);
  if (c.req.query("now") !== "1" && Date.now() - (lastExcerpt.get(id) ?? 0) < 3_000) return c.json({ error: "too soon" }, 429);
  lastExcerpt.set(id, Date.now());
  await db.update(projects).set({ excerpt: body.text }).where(and(eq(projects.id, id), eq(projects.type, "markdown")));
  return c.body(null, 204);
});

projectsApi.get("/:id/blobs/:blob", async (c) => {
  const { id, blob } = c.req.param();
  if (!/^[0-9a-f]{64}$/.test(blob) || !(await roleIn(id, c.get("user").id))) return c.json({ error: "not found" }, 404);
  const data = await readFile(blobPath(id, blob)).catch(() => null);
  if (!data) return c.json({ error: "not found" }, 404);
  return c.body(data, 200, { "Content-Type": "application/octet-stream", "Cache-Control": "private, max-age=31536000, immutable" });
});
