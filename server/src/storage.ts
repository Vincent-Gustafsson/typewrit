// Storage limits: per account (uploads and documents of the projects you own, number of projects owned)
// and for the whole volume (below a floor, uploads and compiles stop until space is freed).
import { readdir, stat, statfs } from "node:fs/promises";
import { join } from "node:path";
import { and, eq, sql } from "drizzle-orm";
import { db, sql as pg } from "./db/index.ts";
import { projectMembers } from "./db/schema.ts";
import { projectDir, projectsRoot } from "./files.ts";
import { log } from "./telemetry.ts";

const MB = 2 ** 20;
export const QUOTA = Number(process.env.STORAGE_QUOTA_MB ?? 500) * MB;
export const MAX_PROJECTS = Number(process.env.MAX_PROJECTS ?? 100);
const MIN_FREE = Number(process.env.MIN_FREE_MB ?? 2048) * MB;

export const quotaMessage = `Your projects can hold up to ${QUOTA / MB} MB of files. Delete some files or projects to make room.`;
export const projectsMessage = `You can own up to ${MAX_PROJECTS} projects. Delete one to make a new one.`;
export const fullMessage = "typewrit's storage is full right now. We're on it: try again later.";

/** The owner's id, who pays for a project's storage */
export async function ownerOf(projectId: string) {
  const [row] = await db.select({ userId: projectMembers.userId }).from(projectMembers)
    .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.role, "owner")));
  return row?.userId;
}

export async function projectsOwned(userId: string) {
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(projectMembers)
    .where(and(eq(projectMembers.userId, userId), eq(projectMembers.role, "owner")));
  return n;
}

async function folderBytes(dir: string) {
  let bytes = 0;
  for (const name of await readdir(dir).catch(() => [] as string[])) bytes += (await stat(join(dir, name)).catch(() => null))?.size ?? 0;
  return bytes;
}

/** Bytes of the projects a user owns: their uploads (blobs) and their documents (the text, in Postgres), and their templates */
export async function storageUsed(userId: string) {
  const rows = await pg<{ id: string; doc: number }[]>`
    select pm.project_id as id, coalesce(octet_length(d.state), 0)::int as doc
    from project_members pm left join documents d on d.project_id = pm.project_id
    where pm.user_id = ${userId} and pm.role = 'owner'`;
  let bytes = 0;
  for (const r of rows) bytes += Number(r.doc) + (await folderBytes(join(projectDir(r.id), ".typewrit", "blobs")));
  const [t] = await pg<{ n: number }[]>`
    select coalesce(sum(t.bytes), 0)::float8 as n from templates t
    join project_members pm on pm.project_id = t.project_id and pm.role = 'owner' where pm.user_id = ${userId}`;
  return bytes + Number(t.n);
}

let checked = { at: 0, low: false };
/** True while the volume has less than MIN_FREE left (checked at most every 10 s; logged as an error, so it alerts) */
export async function diskLow() {
  if (Date.now() - checked.at < 10_000) return checked.low;
  const s = await statfs(projectsRoot).catch(() => null);
  const low = !!s && s.bavail * s.bsize < MIN_FREE;
  if (low) log.error("storage low", { free_mb: s ? Math.round((s.bavail * s.bsize) / MB) : null });
  checked = { at: Date.now(), low };
  return low;
}
