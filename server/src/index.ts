import { Hono, type Context } from "hono";
import { HTTPException } from "hono/http-exception";
import { matchedRoutes } from "hono/route";
import { serve } from "@hono/node-server";
import { db, migrateDb, sql } from "./db/index.ts";
import { eq } from "drizzle-orm";
import { users } from "./db/schema.ts";
import { TOS_VERSION, authApi, authenticated, cleanupSessions, findUser, oidcConfigured, requireUser, sameOrigin, type Identity } from "./auth.ts";
import { projectsApi } from "./projects.ts";
import { typstApi, typstFontsApi } from "./typst.ts";
import { invitesApi, sharingApi } from "./sharing.ts";
import { projectTemplateApi, templatesApi } from "./templates.ts";
import { closeStalePresence, collab } from "./collab.ts";
import { backfillThumbnails } from "./thumbs.ts";
import { countSignup, eventsApi, startJobs } from "./metrics.ts";
import { adminApi } from "./admin.ts";
import { cleanupUnfinishedSignups, meApi } from "./account.ts";
import { keycloakAdmin } from "./keycloak.ts";
import { errorFields, flushLogs, log } from "./telemetry.ts";
import { errorsApi } from "./errors.ts";
import { demoApi } from "./demo.ts";

await migrateDb();
await closeStalePresence();
startJobs([cleanupUnfinishedSignups, cleanupSessions]);

const app = new Hono();
// The pattern of the handler that answered (/api/projects/:id), not the middleware
const routeOf = (c: Context) => matchedRoutes(c).filter((r) => r.method !== "ALL").at(-1)?.path ?? "unmatched";

app.get("/healthz", (c) => c.text("ok"));

// One line per request: the route pattern, never the URL or who asked
app.use("*", async (c, next) => {
  const start = Date.now();
  await next();
  const path = c.req.path;
  if (path === "/healthz" || path === "/readyz") return;
  const status = c.res.status;
  log[status >= 500 ? "error" : status >= 400 ? "warn" : "info"]("request", { method: c.req.method, route: routeOf(c), status, ms: Date.now() - start });
});

app.onError((e, c) => {
  if (e instanceof HTTPException) return e.getResponse();
  log.error("unhandled", { method: c.req.method, route: routeOf(c), ...errorFields(e) });
  return c.json({ error: "server error" }, 500);
});

// Public configuration for the browser
app.get("/api/config", (c) =>
  c.json({
    devLogin: process.env.DEV_LOGIN === "true",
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

app.use("/api/*", sameOrigin);
app.route("/api/auth", authApi);
app.route("/api/errors", errorsApi);
app.route("/api/demo", demoApi);
app.route("/api/typst", typstFontsApi);

const api = new Hono<{ Variables: { identity: Identity } }>().basePath("/api");
api.use("*", authenticated);

api.get("/me", async (c) => {
  const identity = c.get("identity");
  const user = await findUser(identity.sub);
  if (user?.blockedAt) return c.json({ signedUp: true, blocked: true, user: { id: user.id, name: user.name } });
  if (user) return c.json({ signedUp: true, user: { id: user.id, name: user.name }, admin: identity.admin, tipsSeen: !!user.tipsSeenAt });
  // Someone who accepted older Terms keeps the name they chose; a new account starts from the provider's
  const [before] = await db.select({ name: users.name }).from(users).where(eq(users.id, identity.sub));
  return c.json({ signedUp: false, suggestedName: before?.name ?? identity.name, returning: !!before, tosVersion: TOS_VERSION });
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
api.route("/projects", projectTemplateApi);
api.route("/templates", templatesApi);
api.route("/typst", typstApi);
api.route("/events", eventsApi);
api.route("/admin", adminApi);
api.route("/me", meApi);

app.route("/", api);

const server = serve({ fetch: app.fetch, port: 3000 }, (i) => log.info(`api on :${i.port}`));
await collab.listen();
log.info("collab on :3001");
backfillThumbnails().catch((e) => log.error("thumbnail backfill", errorFields(e)));
log.info(`keycloak admin api: ${keycloakAdmin ? "on" : "off"}`);
if (!oidcConfigured) log.error("OIDC_CLIENT_SECRET is not set: logging in will fail");

for (const event of ["uncaughtException", "unhandledRejection"] as const)
  process.on(event, async (e) => {
    log.error(event, errorFields(e));
    await flushLogs();
    process.exit(1);
  });

process.on("SIGTERM", () => {
  server.close(async () => {
    await flushLogs();
    await collab.destroy();
    await sql.end({ timeout: 5 });
    process.exit(0);
  });
});
