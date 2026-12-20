import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Hono } from "hono";
import { and, asc, eq, sql } from "drizzle-orm";
import * as Y from "yjs";
import type { Identity, User } from "./auth.ts";
import { memberChanged, projectFiles, tellProject } from "./collab.ts";
import { db } from "./db/index.ts";
import { projectInvites, projectMembers, projects, users } from "./db/schema.ts";
import { blobPath } from "./files.ts";
import { roleIn } from "./projects.ts";
import { zip } from "./zip.ts";

type Env = { Variables: { identity: Identity; user: User } };
const SHARED_ROLES = ["editor", "viewer"] as const;
type SharedRole = (typeof SHARED_ROLES)[number];
const isSharedRole = (r: unknown): r is SharedRole => SHARED_ROLES.includes(r as SharedRole);
const newToken = () => randomBytes(16).toString("base64url");

// editRequested is only shown to the owner, and to the person who asked
async function membersOf(projectId: string, viewer: string, mine: string) {
  const rows = await db
    .select({ id: users.id, name: users.name, role: projectMembers.role, requested: projectMembers.editRequestedAt })
    .from(projectMembers)
    .innerJoin(users, eq(users.id, projectMembers.userId))
    .where(eq(projectMembers.projectId, projectId))
    .orderBy(sql`${projectMembers.role} = 'owner' desc`, asc(projectMembers.createdAt));
  return rows.map(({ requested, ...m }) => ({ ...m, editRequested: !!requested && (mine === "owner" || m.id === viewer) }));
}

const invitesOf = (projectId: string) =>
  db.select({ role: projectInvites.role, token: projectInvites.token }).from(projectInvites).where(eq(projectInvites.projectId, projectId));

// /api/projects/:id/... : members, invite links, the project as a zip
export const sharingApi = new Hono<Env>()
  .get("/:id/members", async (c) => {
    const id = c.req.param("id");
    const user = c.get("user").id;
    const mine = await roleIn(id, user);
    if (!mine) return c.json({ error: "not found" }, 404);
    return c.json(await membersOf(id, user, mine));
  })
  // A viewer asks the owner to be made an editor; the owner sees it in the share dialog and on the Share button
  .post("/:id/request-edit", async (c) => {
    const id = c.req.param("id");
    const user = c.get("user").id;
    if ((await roleIn(id, user)) !== "viewer") return c.json({ error: "only viewers can ask for edit access" }, 400);
    await db.update(projectMembers).set({ editRequestedAt: sql`coalesce(${projectMembers.editRequestedAt}, now())` }).where(and(eq(projectMembers.projectId, id), eq(projectMembers.userId, user)));
    tellProject(id, { type: "members" });
    return c.body(null, 204);
  })
  .patch("/:id/members/:userId", async (c) => {
    const { id, userId } = c.req.param();
    const mine = await roleIn(id, c.get("user").id);
    if (!mine) return c.json({ error: "not found" }, 404);
    if (mine !== "owner") return c.json({ error: "only the owner can change roles" }, 403);
    const { role } = (await c.req.json().catch(() => ({}))) as { role?: unknown };
    if (!isSharedRole(role)) return c.json({ error: "role must be editor or viewer" }, 400);
    const theirs = await roleIn(id, userId);
    if (!theirs || theirs === "owner") return c.json({ error: "not a member you can change" }, 400);
    await db.update(projectMembers).set({ role, editRequestedAt: null }).where(and(eq(projectMembers.projectId, id), eq(projectMembers.userId, userId)));
    memberChanged(id, userId, role);
    tellProject(id, { type: "members" });
    return c.json(await membersOf(id, c.get("user").id, "owner"));
  })
  // The owner removes someone, or a member leaves
  .delete("/:id/members/:userId", async (c) => {
    const { id, userId } = c.req.param();
    const me = c.get("user").id;
    const mine = await roleIn(id, me);
    if (!mine) return c.json({ error: "not found" }, 404);
    if (mine !== "owner" && userId !== me) return c.json({ error: "only the owner can remove people" }, 403);
    const theirs = await roleIn(id, userId);
    if (!theirs) return c.json({ error: "not a member" }, 404);
    if (theirs === "owner") return c.json({ error: "the owner can't leave; delete the project instead" }, 400);
    await db.delete(projectMembers).where(and(eq(projectMembers.projectId, id), eq(projectMembers.userId, userId)));
    memberChanged(id, userId, null);
    tellProject(id, { type: "members" });
    return c.body(null, 204);
  })
  .get("/:id/invites", async (c) => {
    const id = c.req.param("id");
    const mine = await roleIn(id, c.get("user").id);
    if (!mine) return c.json({ error: "not found" }, 404);
    if (mine !== "owner") return c.json({ error: "only the owner manages invite links" }, 403);
    return c.json(await invitesOf(id));
  })
  // { reset? }: the project's view link, made if there is none; reset replaces it (the old one stops working).
  // A link only ever gives view access: the owner promotes people to editor afterwards.
  .post("/:id/invites", async (c) => {
    const id = c.req.param("id");
    const user = c.get("user");
    const mine = await roleIn(id, user.id);
    if (!mine) return c.json({ error: "not found" }, 404);
    if (mine !== "owner") return c.json({ error: "only the owner manages invite links" }, 403);
    const { reset } = (await c.req.json().catch(() => ({}))) as { reset?: unknown };
    const values = { projectId: id, role: "viewer" as const, token: newToken(), createdBy: user.id };
    if (reset) await db.insert(projectInvites).values(values).onConflictDoUpdate({ target: [projectInvites.projectId, projectInvites.role], set: { token: values.token, createdBy: user.id, createdAt: sql`now()` } });
    else await db.insert(projectInvites).values(values).onConflictDoNothing();
    return c.json(await invitesOf(id));
  })
  .delete("/:id/invites/:role", async (c) => {
    const { id, role } = c.req.param();
    const mine = await roleIn(id, c.get("user").id);
    if (!mine) return c.json({ error: "not found" }, 404);
    if (mine !== "owner") return c.json({ error: "only the owner manages invite links" }, 403);
    if (!isSharedRole(role)) return c.json({ error: "role must be editor or viewer" }, 400);
    await db.delete(projectInvites).where(and(eq(projectInvites.projectId, id), eq(projectInvites.role, role)));
    return c.json(await invitesOf(id));
  })
  .get("/:id/zip", async (c) => {
    const id = c.req.param("id");
    if (!(await roleIn(id, c.get("user").id))) return c.json({ error: "not found" }, 404);
    return c.body(new Uint8Array(zip(await projectEntries(id))), 200, { "Content-Type": "application/zip", "Cache-Control": "no-store" });
  });

/** Every file of the project as path -> bytes (text as UTF-8, uploads from their blobs), sorted */
export async function projectEntries(id: string) {
  const entries: [string, Uint8Array][] = [];
  for (const [path, file] of await projectFiles(id)) {
    if (file instanceof Y.Text) entries.push([path, Buffer.from(file.toString(), "utf8")]);
    else if (/^[0-9a-f]{64}$/.test(file?.blob)) {
      const data = await readFile(blobPath(id, file.blob)).catch(() => null);
      if (data) entries.push([path, data]);
    }
  }
  return entries.sort(([a], [b]) => a.localeCompare(b));
}

const roleRank = { viewer: 0, editor: 1, owner: 2 } as const;

// /api/invites/:token: what the link is for, and joining through it
export const invitesApi = new Hono<Env>()
  .post("/:token", async (c) => {
    const token = c.req.param("token");
    const [invite] = await db
      .select({ projectId: projectInvites.projectId, role: projectInvites.role })
      .from(projectInvites)
      .innerJoin(projects, eq(projects.id, projectInvites.projectId))
      .where(eq(projectInvites.token, token));
    if (!invite) return c.json({ error: "This invite link doesn't work anymore. Ask for a new one." }, 404);
    const user = c.get("user");
    const now = await roleIn(invite.projectId, user.id);
    // A link never lowers a role: an editor opening a view link stays an editor
    if (!now) await db.insert(projectMembers).values({ projectId: invite.projectId, userId: user.id, role: invite.role });
    else if (roleRank[invite.role] > roleRank[now]) {
      await db.update(projectMembers).set({ role: invite.role }).where(and(eq(projectMembers.projectId, invite.projectId), eq(projectMembers.userId, user.id)));
      memberChanged(invite.projectId, user.id, invite.role);
    }
    if (!now || roleRank[invite.role] > roleRank[now]) tellProject(invite.projectId, { type: "members" });
    return c.json({ projectId: invite.projectId });
  });
