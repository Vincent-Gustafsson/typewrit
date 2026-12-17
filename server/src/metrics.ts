import { createHash, randomBytes } from "node:crypto";
import { readdir, rm, stat, statfs } from "node:fs/promises";
import { join } from "node:path";
import { Hono } from "hono";
import * as Y from "yjs";
import { db, sql } from "./db/index.ts";
import { events } from "./db/schema.ts";
import type { User } from "./auth.ts";
import { blobPath, projectDir, projectsRoot } from "./files.ts";
import { errorFields, log } from "./telemetry.ts";

// Days, weeks and months are calendar periods in this time zone
export const TZ = process.env.METRICS_TIMEZONE ?? "Europe/Stockholm";
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date()); // YYYY-MM-DD

// Calendar dates as YYYY-MM-DD; weeks start on Monday
function periods() {
  const [y, m, d] = today().split("-").map(Number);
  const date = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);
  const weekday = (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
  return [
    { period: "day", start: date(y, m - 1, d), end: date(y, m - 1, d + 1) },
    { period: "week", start: date(y, m - 1, d - weekday), end: date(y, m - 1, d - weekday + 7) },
    { period: "month", start: date(y, m - 1, 1), end: date(y, m, 1) },
  ] as const;
}

const country = (header?: string) => {
  const c = (header ?? "").toUpperCase();
  return /^[A-Z][A-Z0-9]$/.test(c) ? c : "XX";
};

const salts = new Map<string, Buffer>();
async function saltFor(key: string, end: string) {
  let salt = salts.get(key);
  if (salt) return salt;
  await sql`insert into metric_salts (period, salt, ends_at) values (${key}, ${randomBytes(32)}, ${end}::timestamp at time zone ${TZ}) on conflict do nothing`;
  const [row] = await sql`select salt from metric_salts where period = ${key}`;
  salts.set(key, (salt = row.salt as Buffer));
  return salt;
}

const counted = new Map<string, string>(); // user id -> the day they were last counted
const touched = new Map<string, number>(); // user id -> when users.last_active_at was last written (at most once a minute)

/** Someone did something (a request, opening or editing in a project): users.last_active_at, at most once a minute */
export function touch(userId: string) {
  const now = Date.now();
  if (now - (touched.get(userId) ?? 0) < 60_000) return;
  touched.set(userId, now);
  sql`update users set last_active_at = now() where id = ${userId}`.catch((e) => log.error("metrics", errorFields(e)));
}

/** A signed-up user did something: count them once a day as active in their country (CF-IPCountry) */
export function seen(user: User, countryHeader?: string) {
  touch(user.id);
  const day = today();
  if (counted.get(user.id) === day) return;
  counted.set(user.id, day);
  record(user.id, country(countryHeader)).catch((e) => {
    counted.delete(user.id);
    log.error("metrics", errorFields(e));
  });
}

async function record(userId: string, country: string) {
  for (const p of periods()) {
    const start = p.start;
    const salt = await saltFor(`${p.period}:${start}`, p.end);
    const hash = createHash("sha256").update(salt).update(userId).digest();
    await sql`insert into country_seen (period, start, country, hash) values (${p.period}, ${start}, ${country}, ${hash}) on conflict do nothing`;
  }
}

export async function countSignup(countryHeader?: string) {
  const month = periods()[2].start;
  await sql`insert into signup_countries (month, country, count) values (${month}, ${country(countryHeader)}, 1)
    on conflict (month, country) do update set count = signup_countries.count + 1`;
}

// POST /api/events { events: [{ name, props? }] }
export const eventsApi = new Hono<{ Variables: { user: User } }>();

eventsApi.post("/", async (c) => {
  const body = (await c.req.json().catch(() => null)) as { events?: unknown } | null;
  const list = Array.isArray(body?.events) ? (body.events as Record<string, unknown>[]) : [];
  if (!list.length || list.length > 50) return c.json({ error: "send 1 to 50 events" }, 400);
  const rows = [];
  for (const e of list) {
    const name = e?.name;
    const props = e?.props ?? null;
    if (typeof name !== "string" || !/^[a-z0-9_.:-]{1,64}$/.test(name)) return c.json({ error: "bad event name" }, 400);
    if (props !== null && (typeof props !== "object" || Array.isArray(props) || JSON.stringify(props).length > 2000))
      return c.json({ error: "props must be a small object" }, 400);
    rows.push({ userId: c.get("user").id, name, props });
  }
  await db.insert(events).values(rows);
  return c.body(null, 204);
});

// Each project's size is sampled every 10 minutes (the admin's Users and Projects tabs and biggest lists read the latest sample)
const SAMPLE_EVERY = 10 * 60 * 1000;
let sampling = false;
let sampledAt: number | null = null;
export const lastSampled = () => sampledAt;
async function runSample() {
  if (sampling) return;
  sampling = true;
  try {
    await sampleStorage();
    sampledAt = Date.now();
  } catch (e) {
    log.error("storage sample", errorFields(e));
  } finally {
    sampling = false;
  }
}

// Runs at startup and hourly; each step only does what's missing
let running = false;
export function startJobs(more: (() => Promise<unknown>)[] = []) {
  setInterval(runSample, SAMPLE_EVERY).unref();
  const tick = () => {
    if (running) return;
    running = true;
    jobs()
      .then(async () => { for (const job of more) await job(); })
      .catch((e) => log.error("metrics job", errorFields(e)))
      .finally(() => (running = false));
  };
  tick();
  setInterval(tick, 60 * 60 * 1000).unref();
}

async function jobs() {
  salts.clear();
  await sql`delete from metric_salts where ends_at <= now()`;
  await removeOrphanBlobs();
  await runSample();
  const days = await sql`
    select to_char(d, 'YYYY-MM-DD') as day
    from generate_series((select min(created_at) at time zone ${TZ} from users)::date, (now() at time zone ${TZ})::date - 1, interval '1 day') d
    where not exists (select 1 from daily_stats s where s.day = d::date and s.rolled_up_at is not null)
    order by d`;
  for (const { day } of days) await rollUp(day);
  // Only after the rollup: detailed rows are kept 24 months
  await sql`delete from presence where connected_at < now() - interval '24 months'`;
  await sql`delete from compiles where started_at < now() - interval '24 months'`;
  await sql`delete from events where at < now() - interval '24 months'`;
  await sql`delete from template_reports where created_at < now() - interval '90 days'`;
}

const ACTIVITY = [
  "users_total", "new_users", "active_users", "editors", "sessions", "session_minutes_total", "session_minutes_p50",
  "session_minutes_p95", "projects_edited", "projects_collaborative", "projects_total", "projects_latex", "projects_typst",
  "projects_markdown", "projects_created", "compiles", "compiles_failed", "compiles_timed_out", "compiles_recompile",
  "compile_ms_p50", "compile_ms_p95", "compile_ms_max", "compile_pages_p50", "events", "rolled_up_at",
];

async function rollUp(day: string) {
  // The day's midnights in TZ (23 or 25 hours apart when the clocks change)
  const [{ from, to }] = await sql`
    select (${day}::date::timestamp at time zone ${TZ})::text as from, ((${day}::date + 1)::timestamp at time zone ${TZ})::text as to`;
  const minutes = sql`extract(epoch from disconnected_at - connected_at) / 60`;
  await sql`
    insert into daily_stats (day, ${sql.unsafe(ACTIVITY.join(", "))})
    select ${day}::date,
      (select count(*) from users where created_at < ${to}),
      (select count(*) from users where created_at >= ${from} and created_at < ${to}),
      (select case when exists (select 1 from country_seen where period = 'day' and start <= ${day}::date)
        then (select count(distinct hash) from country_seen where period = 'day' and start = ${day}::date) end),
      p.editors, p.sessions, p.total, p.p50, p.p95, p.projects,
      (select count(*) from (select project_id from presence where connected_at >= ${from} and connected_at < ${to} and project_id is not null
        group by project_id having count(distinct user_id) > 1) x),
      t.total, t.latex, t.typst, t.markdown,
      (select count(*) from projects where created_at >= ${from} and created_at < ${to}),
      c.n, c.failed, c.timed_out, c.recompile, c.p50, c.p95, c.max, c.pages,
      (select count(*) from events where at >= ${from} and at < ${to}),
      now()
    from
      (select count(distinct user_id) as editors, count(*) as sessions, sum(${minutes}) as total,
        percentile_cont(0.5) within group (order by ${minutes}) as p50, percentile_cont(0.95) within group (order by ${minutes}) as p95,
        count(distinct project_id) as projects
       from presence where connected_at >= ${from} and connected_at < ${to}) p,
      (select count(*) as total, count(*) filter (where type = 'latex') as latex, count(*) filter (where type = 'typst') as typst,
        count(*) filter (where type = 'markdown') as markdown
       from projects where created_at < ${to}) t,
      (select count(*) as n, count(*) filter (where not ok) as failed, count(*) filter (where timed_out) as timed_out,
        count(*) filter (where reason = 'recompile') as recompile,
        percentile_cont(0.5) within group (order by duration_ms) as p50, percentile_cont(0.95) within group (order by duration_ms) as p95,
        max(duration_ms) as max, percentile_cont(0.5) within group (order by pages) as pages
       from compiles where started_at >= ${from} and started_at < ${to}) c
    on conflict (day) do update set ${sql.unsafe(ACTIVITY.map((k) => `${k} = excluded.${k}`).join(", "))}`;
}

export async function dirSize(dir: string): Promise<number> {
  let total = 0;
  for (const e of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
    const p = join(dir, e.name);
    if (e.isDirectory()) total += await dirSize(p);
    else if (e.isFile()) total += (await stat(p)).size;
  }
  return total;
}

// The totals, measured now; kept for a minute so opening the admin site repeatedly doesn't walk the volume every time
let measured: { at: number; databaseBytes: number; filesBytes: number; volumeBytes: number; volumeFreeBytes: number } | undefined;
export async function measureStorage(fresh = false) {
  if (!fresh && measured && Date.now() - measured.at < 60_000) return measured;
  const [{ bytes }] = await sql`select pg_database_size(current_database())::float8 as bytes`;
  const fs = await statfs(projectsRoot);
  measured = {
    at: Date.now(), databaseBytes: Number(bytes), filesBytes: await dirSize(projectsRoot),
    volumeBytes: fs.bsize * fs.blocks, volumeFreeBytes: fs.bsize * fs.bavail,
  };
  return measured;
}

// Each project's size (today's row is overwritten every time), and once a day the totals against the volume
async function sampleStorage() {
  const day = today();
  for (const { id } of await sql`select id from projects`) {
    const [doc] = await sql`select state from documents where project_id = ${id}`;
    let files = 0;
    if (doc) {
      const ydoc = new Y.Doc();
      Y.applyUpdate(ydoc, doc.state);
      files = ydoc.getMap("files").size;
      ydoc.destroy();
    }
    const dir = projectDir(id);
    await sql`insert into storage_samples (day, project_id, document_bytes, blob_bytes, disk_bytes, files)
      values (${day}, ${id}, ${doc ? doc.state.length : 0}, ${await dirSize(join(dir, ".typewrit", "blobs"))}, ${await dirSize(dir)}, ${files})
      on conflict (day, project_id) do update set document_bytes = excluded.document_bytes, blob_bytes = excluded.blob_bytes,
        disk_bytes = excluded.disk_bytes, files = excluded.files`;
  }
  const [done] = await sql`select 1 from daily_stats where day = ${day} and database_bytes is not null`;
  if (done) return;
  const m = await measureStorage(true);
  await sql`insert into daily_stats (day, database_bytes, files_bytes, volume_bytes, volume_free_bytes)
    values (${day}, ${m.databaseBytes}, ${m.filesBytes}, ${m.volumeBytes}, ${m.volumeFreeBytes})
    on conflict (day) do update set database_bytes = excluded.database_bytes, files_bytes = excluded.files_bytes,
      volume_bytes = excluded.volume_bytes, volume_free_bytes = excluded.volume_free_bytes`;
}

// Uploads stay on disk after the file is deleted from the project. Blobs no file refers to any more go,
// but only after a day: an upload exists before its file entry does, and the document is saved a moment after edits.
const ORPHAN_AFTER = 24 * 60 * 60 * 1000;
async function removeOrphanBlobs() {
  let freed = 0;
  let count = 0;
  for (const { id } of await sql`select id from projects`) {
    const [doc] = await sql`select state from documents where project_id = ${id}`;
    if (!doc) continue;
    const ydoc = new Y.Doc();
    Y.applyUpdate(ydoc, doc.state);
    const used = new Set<string>();
    for (const entry of ydoc.getMap("files").values()) if (!(entry instanceof Y.Text)) used.add((entry as { blob?: string })?.blob ?? "");
    ydoc.destroy();
    const dir = join(projectDir(id), ".typewrit", "blobs");
    for (const name of await readdir(dir).catch(() => [])) {
      if (used.has(name) || !/^[0-9a-f]{64}$/.test(name)) continue;
      const info = await stat(blobPath(id, name)).catch(() => null);
      if (!info?.isFile() || Date.now() - info.mtimeMs < ORPHAN_AFTER) continue;
      await rm(blobPath(id, name), { force: true });
      freed += info.size;
      count++;
    }
  }
  if (count) log.info("removed unused uploads", { count, freed });
}
