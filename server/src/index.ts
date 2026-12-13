// Placeholder API: just enough to prove the deployment works end to end (image, database
// connection, probes). The real server gets rewritten on top of this.
import { Hono } from "hono";
import { serve } from "@hono/node-server";
import postgres from "postgres";

const sql = postgres(process.env.DATABASE_URL ?? "", { max: 5 });
const app = new Hono();

// Liveness: the process answers. No database here, or a database outage would restart the pod.
app.get("/healthz", (c) => c.text("ok"));

// Readiness: we can reach Postgres. Failing this only takes the pod out of the Service.
app.get("/readyz", async (c) => {
  try {
    await sql`select 1`;
    return c.text("ok");
  } catch {
    return c.text("database unreachable", 503);
  }
});

// What the placeholder page shows
app.get("/api/status", async (c) => {
  try {
    const [row] = await sql`select current_setting('server_version') as version`;
    return c.json({ api: "ok", version: process.env.APP_VERSION ?? "dev", postgres: row.version });
  } catch (e) {
    return c.json({ api: "ok", version: process.env.APP_VERSION ?? "dev", postgres: null, error: String(e) }, 503);
  }
});

const server = serve({ fetch: app.fetch, port: 3000 }, (i) => console.log(`api on :${i.port}`));

// Kubernetes sends SIGTERM before stopping the pod: finish open requests, close the pool
process.on("SIGTERM", () => {
  server.close(async () => {
    await sql.end({ timeout: 5 });
    process.exit(0);
  });
});
