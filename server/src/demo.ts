// POST /api/demo/compile: the guest demo's LaTeX. Open to anyone, so it is small and limited: one file of at most 50 KB, pdflatex only,
// one compile at a time (a short queue), 20 per hour per address, a cap per day, and an env switch (DEMO_LATEX=off).
// Nothing is kept: the files live in a temp folder that is deleted after, and only counters go to the database.
// The address is only held in memory, as in errors.ts: never logged, shipped or stored.
import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { sql } from "./db/index.ts";
import { latexmk } from "./compile.ts";
import { projectsRoot } from "./files.ts";
import { TZ } from "./metrics.ts";
import { errorFields, log } from "./telemetry.ts";

export const demoApi = new Hono();

const MAX_SOURCE = 50_000;
const MAX_PDF = 5_000_000;
const PER_HOUR = 20;
const HOUR = 3_600_000;
const DAILY_CAP = Number(process.env.DEMO_DAILY_CAP ?? 500);
const QUEUE = 3; // compiles waiting for the one running

const dir = join(projectsRoot, ".demo");
await rm(dir, { recursive: true, force: true }).catch(() => {}); // left over from a crash
await mkdir(dir, { recursive: true }).catch(() => {});

const hits = new Map<string, number[]>();
function overLimit(key: string) {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < HOUR);
  if (recent.length >= PER_HOUR) {
    hits.set(key, recent);
    return Math.ceil((recent[0] + HOUR - now) / 1000);
  }
  hits.set(key, [...recent, now]);
  if (hits.size > 10_000) for (const [k, v] of hits) if (now - v[v.length - 1] > HOUR) hits.delete(k);
  return 0;
}

let today = { day: "", n: 0 };
function overDailyCap() {
  const day = new Date().toISOString().slice(0, 10);
  if (today.day !== day) today = { day, n: 0 };
  return ++today.n > DAILY_CAP;
}

async function count(kind: "compiles" | "failed" | "limited") {
  const [compiles, failed, limited] = [kind === "compiles" ? 1 : 0, kind === "failed" ? 1 : 0, kind === "limited" ? 1 : 0];
  await sql`
    insert into demo_stats (day, compiles, failed, limited) values ((now() at time zone ${TZ})::date, ${compiles}, ${failed}, ${limited})
    on conflict (day) do update set compiles = demo_stats.compiles + ${compiles}, failed = demo_stats.failed + ${failed}, limited = demo_stats.limited + ${limited}`
    .catch((e) => log.error("demo stats", errorFields(e)));
}

type Built = { ok: true; pdf: Uint8Array; pages: number | null } | { ok: false; log: string };
async function build(source: string): Promise<Built> {
  const work = await mkdtemp(join(dir, "c-"));
  try {
    await writeFile(join(work, "main.tex"), source);
    const r = await latexmk(work, "main.tex", "pdflatex", true);
    if (!r.ok) return { ok: false, log: r.timedOut ? "The demo stopped this compile because it took too long." : r.log.slice(-60_000) };
    const pdf = await readFile(join(work, "main.pdf"));
    if (pdf.length > MAX_PDF) return { ok: false, log: "The PDF is too big for the demo." };
    return { ok: true, pdf, pages: r.pages };
  } finally {
    await rm(work, { recursive: true, force: true }).catch(() => {});
  }
}

let chain: Promise<unknown> = Promise.resolve();
let waiting = 0;

const tooBig = (c: Context) => c.json({ error: "The demo takes up to 50 KB of text." }, 413);

// bodyLimit also stops a body sent without a length (chunked) at 50 KB, instead of reading all of it first
demoApi.post("/compile", bodyLimit({ maxSize: MAX_SOURCE, onError: tooBig }), async (c) => {
  if (process.env.DEMO_LATEX === "off") return c.json({ error: "The LaTeX demo is switched off right now." }, 503);
  if (Number(c.req.header("content-length") ?? 0) > MAX_SOURCE) return c.json({ error: "The demo takes up to 50 KB of text." }, 413);
  const source = await c.req.text();
  if (!source.trim()) return c.json({ error: "Nothing to compile." }, 400);
  if (Buffer.byteLength(source) > MAX_SOURCE) return c.json({ error: "The demo takes up to 50 KB of text." }, 413);

  const key = c.req.header("cf-connecting-ip") ?? c.req.header("x-forwarded-for")?.split(",")[0].trim() ?? "local";
  const wait = overLimit(key);
  if (wait) {
    count("limited");
    return c.json({ error: "You've used the demo's compiles for this hour. Log in to keep going.", retryAfter: wait }, 429, { "Retry-After": String(wait) });
  }
  if (overDailyCap() || waiting >= QUEUE) {
    count("limited");
    return c.json({ error: "The demo is busy right now. Try again in a moment, or log in." }, 503);
  }

  waiting++;
  const job = chain.then(() => build(source));
  chain = job.catch(() => {});
  let result: Built;
  try {
    result = await job;
  } catch (e) {
    log.error("demo compile", errorFields(e));
    return c.json({ error: "Something went wrong compiling the demo." }, 500);
  } finally {
    waiting--;
  }
  await count("compiles");
  if (!result.ok) {
    await count("failed");
    return c.json({ log: result.log }, 422);
  }
  return c.body(result.pdf as unknown as ArrayBuffer, 200, {
    "Content-Type": "application/pdf", "Cache-Control": "no-store", "X-Pages": String(result.pages ?? ""),
  });
});
