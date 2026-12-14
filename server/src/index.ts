import { Hono } from "hono";
import { serve } from "@hono/node-server";
import { db, migrateDb, sql } from "./db/index.ts";
import { eq } from "drizzle-orm";
import { users } from "./db/schema.ts";
import { TOS_VERSION, authenticated, findUser, requireUser, type Identity } from "./auth.ts";
import { projectsApi } from "./projects.ts";
import { typstApi } from "./typst.ts";
import { invitesApi, sharingApi } from "./sharing.ts";
import { closeStalePresence, collab } from "./collab.ts";
import { countSignup, eventsApi, startJobs } from "./metrics.ts";
import { adminApi } from "./admin.ts";
import { cleanupUnfinishedSignups, meApi } from "./account.ts";

await migrateDb();
await closeStalePresence();
startJobs([cleanupUnfinishedSignups]);

const app = new Hono();

app.get("/healthz", (c) => c.text("ok"));

// What the browser needs before login: where Keycloak is (its public issuer), whether the fake test login is on, Umami
app.get("/api/config", (c) =>
  c.json({
    issuer: (process.env.OIDC_ISSUER ?? "").split(",")[0].trim(),
    clientId: process.env.OIDC_CLIENT_ID,
    devLogin: process.env.DEV_LOGIN === "true",
    // Visit analytics: only when both are set
    umami: process.env.UMAMI_URL && process.env.UMAMI_WEBSITE_ID ? { url: process.env.UMAMI_URL, websiteId: process.env.UMAMI_WEBSITE_ID } : null,
  }),
);

app.get("/readyz", async (c) => {
  try {
    await sql`select 1`;
    return c.text("ok");
  } catch {
    return c.text("database unreachable", 503);
  }
});

const api = new Hono<{ Variables: { identity: Identity } }>().basePath("/api");
api.use("*", authenticated);

api.get("/me", async (c) => {
  const identity = c.get("identity");
  const user = await findUser(identity.sub);
  if (user?.blockedAt) return c.json({ signedUp: true, blocked: true, user: { id: user.id, name: user.name } });
  if (user) return c.json({ signedUp: true, user: { id: user.id, name: user.name }, admin: identity.admin });
  return c.json({ signedUp: false, suggestedName: identity.name, tosVersion: TOS_VERSION });
});

api.post("/signup", async (c) => {
  const identity = c.get("identity");
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!name || name.length > 80) return c.json({ error: "name must be 1 to 80 characters" }, 400);
  if (body.tosVersion !== TOS_VERSION) return c.json({ error: "accept the current terms" }, 400);
  const accepted = { tosVersion: TOS_VERSION, tosAcceptedAt: new Date() };
  const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.id, identity.sub));
  await db
    .insert(users)
    .values({ id: identity.sub, name, email: identity.email, ...accepted })
    .onConflictDoUpdate({ target: users.id, set: { name, email: identity.email, ...accepted } });
  if (!existing) await countSignup(c.req.header("cf-ipcountry"));
  return c.json({ signedUp: true, user: { id: identity.sub, name } });
});

api.use("*", requireUser);
api.route("/projects", projectsApi);
api.route("/projects", sharingApi);
api.route("/invites", invitesApi);
api.route("/typst", typstApi);
api.route("/events", eventsApi);
api.route("/admin", adminApi);
api.route("/me", meApi);

app.route("/", api);

const server = serve({ fetch: app.fetch, port: 3000 }, (i) => console.log(`api on :${i.port}`));
await collab.listen();
console.log("collab on :3001");

process.on("SIGTERM", () => {
  server.close(async () => {
    await collab.destroy();
    await sql.end({ timeout: 5 });
    process.exit(0);
  });
});
