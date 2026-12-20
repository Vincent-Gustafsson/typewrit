import { rm } from "node:fs/promises";
import { Hono } from "hono";
import { sql } from "./db/index.ts";
import { endUserSessions, type User } from "./auth.ts";
import { closeConnections, commentsBy, removeCommentsBy } from "./collab.ts";
import { projectDir, templateDir } from "./files.ts";
import { deleteKeycloakUser, keycloakAdmin, providerUsers } from "./keycloak.ts";
import { projectEntries } from "./sharing.ts";
import { MAX_PROJECTS, projectsOwned, QUOTA, storageUsed } from "./storage.ts";
import { zip } from "./zip.ts";
import { errorFields, log } from "./telemetry.ts";

/** Deletes a user, the projects they own and their Keycloak user. Returns null if there was no such user. */
export async function deleteAccount(id: string) {
  const owned = (await sql`select project_id from project_members where user_id = ${id} and role = 'owner'`).map((r) => r.project_id as string);
  const [row] = await sql.begin(async (tx) => {
    if (owned.length) await tx`delete from projects where id in ${tx(owned)}`;
    return tx`delete from users where id = ${id} returning id`;
  });
  if (!row) return null;
  await endUserSessions(id);
  closeConnections((projectId, userId) => userId === id || owned.includes(projectId));
  // The comments they wrote in other people's projects (their own projects' comments went with the rows)
  await removeCommentsBy(id, owned).catch((e) => log.error("account: comments not removed", errorFields(e)));
  for (const p of owned) {
    await rm(projectDir(p), { recursive: true, force: true });
    await rm(templateDir(p), { recursive: true, force: true });
  }
  let keycloak: string;
  try {
    keycloak = await deleteKeycloakUser(id);
  } catch (e) {
    keycloak = (e as Error).message;
  }
  if (keycloak !== "deleted") log.error("account: Keycloak user not deleted", { keycloak });
  return { projects: owned.length, keycloak };
}

// Keycloak users who never finished sign-up
const UNFINISHED_DAYS = 7;
export async function cleanupUnfinishedSignups() {
  if (!keycloakAdmin) return;
  const old = (await providerUsers()).filter((u) => u.createdTimestamp < Date.now() - UNFINISHED_DAYS * 86_400_000);
  if (!old.length) return;
  const known = new Set((await sql`select id from users where id in ${sql(old.map((u) => u.id))}`).map((r) => r.id as string));
  for (const u of old) if (!known.has(u.id)) await deleteKeycloakUser(u.id);
}

const json = (value: unknown) => Buffer.from(JSON.stringify(value, null, 2) + "\n", "utf8");
const safeName = (name: string) => name.replace(/[\\/:*?"<>|\x00-\x1f]+/g, "-").trim() || "project";

export const meApi = new Hono<{ Variables: { user: User } }>();

meApi.get("/export", async (c) => {
  const id = c.get("user").id;
  const [account] = await sql`
    select id, name, email, created_at, last_active_at, tos_version, tos_accepted_at, tips_seen_at from users where id = ${id}`;
  const projects = await sql`
    select p.id, p.name, p.type, p.created_at, m.role, m.edit_requested_at from project_members m join projects p on p.id = m.project_id
    where m.user_id = ${id} order by p.created_at`;
  const sessions = await sql`
    select p.name as project, s.connected_at, s.disconnected_at from presence s left join projects p on p.id = s.project_id
    where s.user_id = ${id} order by s.connected_at`;
  const compiles = await sql`
    select p.name as project, k.reason, k.engine, k.started_at, k.duration_ms, k.ok, k.pages from compiles k
    left join projects p on p.id = k.project_id where k.user_id = ${id} order by k.started_at`;
  const events = await sql`select name, props, at from events where user_id = ${id} order by at`;
  const names = new Map(projects.map((p) => [p.id as string, p.name as string]));
  const comments = (await commentsBy(id)).map(({ projectId, ...c }) => ({ project: names.get(projectId) ?? null, ...c }));

  const entries: [string, Uint8Array][] = [
    ["README.txt", Buffer.from(
      "Your data from typewrit.app.\n\n" +
      "account.json   your account: name, email, when you joined, accepted the terms and were last active\n" +
      "projects.json  the projects you're in, your role, and when you asked for edit access\n" +
      "projects/      their files\n" +
      "sessions.json  when you had a project open (kept 24 months)\n" +
      "compiles.json  the LaTeX compiles you started (kept 24 months)\n" +
      "events.json    which features you used (kept 24 months)\n" +
      "comments.json  the comments and replies you wrote\n", "utf8")],
    ["account.json", json(account)],
    ["projects.json", json(projects)],
    ["sessions.json", json(sessions)],
    ["compiles.json", json(compiles)],
    ["events.json", json(events)],
    ["comments.json", json(comments)],
  ];
  const used = new Set<string>();
  for (const p of projects) {
    let folder = safeName(p.name);
    for (let n = 2; used.has(folder.toLowerCase()); n++) folder = `${safeName(p.name)} (${n})`;
    used.add(folder.toLowerCase());
    for (const [path, data] of await projectEntries(p.id)) entries.push([`projects/${folder}/${path}`, data]);
  }
  return c.body(new Uint8Array(zip(entries)), 200, { "Content-Type": "application/zip", "Cache-Control": "no-store" });
});

// What the account menu shows: used against the limits (see storage.ts)
meApi.get("/storage", async (c) => {
  const id = c.get("user").id;
  return c.json({ used: await storageUsed(id), quota: QUOTA, projects: await projectsOwned(id), maxProjects: MAX_PROJECTS });
});

meApi.post("/tips", async (c) => {
  await sql`update users set tips_seen_at = coalesce(tips_seen_at, now()) where id = ${c.get("user").id}`;
  return c.body(null, 204);
});

// The typed name must match the display name
meApi.delete("/", async (c) => {
  const user = c.get("user");
  const { name } = (await c.req.json().catch(() => ({}))) as { name?: unknown };
  if (typeof name !== "string" || name.trim() !== user.name.trim()) return c.json({ error: "type your name to confirm" }, 400);
  const result = await deleteAccount(user.id);
  return result ? c.json(result) : c.json({ error: "not found" }, 404);
});
