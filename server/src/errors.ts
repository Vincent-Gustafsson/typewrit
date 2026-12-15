// POST /api/errors: what the browser's error reporter sends. Open to anyone (errors happen before login too), so it is small,
// rate limited, and stores nothing about the person: no IP, no user id, no cookies. The browser is reduced to its name and version.
import { Hono } from "hono";
import { resolveStack } from "./sourcemaps.ts";
import { scrub, ship, release } from "./telemetry.ts";

export const errorsApi = new Hono();

const hits = new Map<string, { n: number; since: number }>();
const WINDOW = 60_000;
const PER_IP = 20;
let total = { n: 0, since: Date.now() };
const TOTAL = 300;

// The address is only used to count requests for a minute; it is never logged or shipped
function allowed(key: string) {
  const now = Date.now();
  if (now - total.since > WINDOW) total = { n: 0, since: now };
  if (++total.n > TOTAL) return false;
  const h = hits.get(key);
  if (!h || now - h.since > WINDOW) {
    hits.set(key, { n: 1, since: now });
    if (hits.size > 10_000) for (const [k, v] of hits) if (now - v.since > WINDOW) hits.delete(k);
    return true;
  }
  return ++h.n <= PER_IP;
}

function browserOf(ua: string) {
  const m = /(Edg|OPR|Firefox|FxiOS|CriOS|Chrome|Version)\/(\d+)/.exec(ua);
  const name = !m ? "other" : { Edg: "Edge", OPR: "Opera", FxiOS: "Firefox", CriOS: "Chrome", Version: "Safari" }[m[1]] ?? m[1];
  const os = /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Windows/.test(ua) ? "Windows" : /Mac OS X/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "other";
  return { browser: m ? `${name} ${m[2]}` : name, os };
}

const text = (v: unknown, max: number) => (typeof v === "string" ? scrub(v, max) : undefined);
const kinds = new Set(["error", "unhandledrejection", "caught"]);

errorsApi.post("/", async (c) => {
  const key = c.req.header("cf-connecting-ip") ?? c.req.header("x-forwarded-for")?.split(",")[0].trim() ?? "local";
  if (!allowed(key)) return c.body(null, 429);
  if (Number(c.req.header("content-length") ?? 0) > 16_000) return c.body(null, 413);
  const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
  const message = text(body?.message, 500);
  if (!body || !message) return c.body(null, 400);
  const kind = typeof body.kind === "string" && kinds.has(body.kind) ? body.kind : "error";
  const stack = text(body.stack, 6000);
  ship("browser", {
    kind,
    message,
    stack,
    stack_resolved: stack && scrub(await resolveStack(stack), 6000),
    part: text(body.where, 60), // which part of the app caught it
    route: text(body.route, 80), // a route pattern such as /p/:id, never a real URL
    client_release: text(body.release, 40),
    release,
    ...browserOf(c.req.header("user-agent") ?? ""),
  });
  return c.body(null, 204);
});
