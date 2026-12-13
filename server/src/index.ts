import { Hono } from "hono";
import { serve } from "@hono/node-server";
import postgres from "postgres";

const sql = postgres(process.env.DATABASE_URL ?? "", { max: 5 });
const app = new Hono();

app.get("/healthz", (c) => c.text("ok"));

app.get("/readyz", async (c) => {
  try {
    await sql`select 1`;
    return c.text("ok");
  } catch {
    return c.text("database unreachable", 503);
  }
});

app.get("/api/status", async (c) => {
  try {
    const [row] = await sql`select current_setting('server_version') as version`;
    return c.json({ api: "ok", version: process.env.APP_VERSION ?? "dev", postgres: row.version });
  } catch (e) {
    return c.json({ api: "ok", version: process.env.APP_VERSION ?? "dev", postgres: null, error: String(e) }, 503);
  }
});

const server = serve({ fetch: app.fetch, port: 3000 }, (i) => console.log(`api on :${i.port}`));

process.on("SIGTERM", () => {
  server.close(async () => {
    await sql.end({ timeout: 5 });
    process.exit(0);
  });
});
