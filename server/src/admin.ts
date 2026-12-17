import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { sql } from "./db/index.ts";
import type { Identity, User } from "./auth.ts";
import { closeConnections, onlineNow, onlineUsers } from "./collab.ts";
import { deleteAccount } from "./account.ts";
import { lastSampled, measureStorage, TZ } from "./metrics.ts";

type Env = { Variables: { identity: Identity; user: User } };

export const adminApi = new Hono<Env>();

adminApi.use(
  "*",
  createMiddleware<Env>(async (c, next) => {
    if (!c.get("identity").admin) return c.json({ error: "admins only" }, 403);
    await next();
  }),
);

// Timestamps as epoch milliseconds
const ms = (column: string) => sql.unsafe(`(extract(epoch from ${column}) * 1000)::float8`);

const like = (q: string | undefined) => `%${(q ?? "").trim().replace(/[\\%_]/g, (m) => "\\" + m)}%`;

// Latest storage sample per project
const latestSizes = sql`
  select s.project_id, s.document_bytes + s.disk_bytes as bytes, s.document_bytes + s.blob_bytes as quota_bytes, s.files
  from storage_samples s where s.day = (select max(day) from storage_samples)`;

adminApi.get("/overview", async (c) => {
  const [today] = await sql`
    select
      (select count(distinct hash) from country_seen where period = 'day' and start = (now() at time zone ${TZ})::date)::int as active,
      (select count(*) from users where created_at >= date_trunc('day', now() at time zone ${TZ}) at time zone ${TZ})::int as signups,
      (select count(*) from compiles where started_at >= date_trunc('day', now() at time zone ${TZ}) at time zone ${TZ})::int as compiles,
      (select count(*) from compiles where not ok and started_at >= date_trunc('day', now() at time zone ${TZ}) at time zone ${TZ})::int as failed,
      (select coalesce(sum(compiles), 0) from demo_stats where day = (now() at time zone ${TZ})::date)::int as demo,
      (select count(*) from users)::int as users,
      (select count(*) from users where blocked_at is not null)::int as blocked,
      (select count(*) from projects)::int as projects,
      (select count(*) from templates where listing <> 'none')::int as templates,
      (select count(*) from projects k join templates t on t.project_id = k.template_of where t.listing <> 'none')::int as template_uses,
      (select count(*) from template_reports)::int as template_reports,
      (select count(distinct project_id) from template_reports)::int as reported_templates`;
  const days = await sql`
    select to_char(day, 'YYYY-MM-DD') as day, users_total, active_users, new_users, editors, sessions, compiles, compiles_failed,
      compile_ms_p50, compile_ms_p95, session_minutes_p50
    from daily_stats where rolled_up_at is not null and day > (now() at time zone ${TZ})::date - 181 order by day`;
  const active = await sql`
    select period, to_char(start, 'YYYY-MM-DD') as start, count(distinct hash)::int as users
    from country_seen
    where (period = 'week' and start > (now() at time zone ${TZ})::date - 7 * 12)
       or (period = 'month' and start > (now() at time zone ${TZ})::date - interval '12 months')
    group by period, start order by start`;
  const countries = await sql`
    select country, count(*)::int as users from country_seen
    where period = 'month' and start = date_trunc('month', now() at time zone ${TZ})::date
    group by country order by users desc, country`;
  const signupCountries = await sql`
    select country, sum(count)::int as users from signup_countries group by country order by users desc, country`;
  const demo = await sql`
    select to_char(day, 'YYYY-MM-DD') as day, compiles, failed, limited
    from demo_stats where day > (now() at time zone ${TZ})::date - 181 order by day`;
  const live = await measureStorage();
  const storage = { at: live.at, database_bytes: live.databaseBytes, files_bytes: live.filesBytes, volume_bytes: live.volumeBytes, volume_free_bytes: live.volumeFreeBytes };
  const storageDays = await sql`
    select to_char(day, 'YYYY-MM-DD') as day, database_bytes::float8 as database_bytes, files_bytes::float8 as files_bytes
    from daily_stats where database_bytes is not null and day > (now() at time zone ${TZ})::date - 181 order by day`;
  const biggestProjects = await sql`
    select p.id, p.name, u.name as owner, s.bytes::float8 as bytes, s.files
    from (${latestSizes}) s join projects p on p.id = s.project_id
    left join project_members m on m.project_id = p.id and m.role = 'owner' left join users u on u.id = m.user_id
    order by s.bytes desc limit 10`;
  const biggestUsers = await sql`
    select u.id, u.name, sum(s.bytes)::float8 as bytes, count(*)::int as projects
    from (${latestSizes}) s join project_members m on m.project_id = s.project_id and m.role = 'owner' join users u on u.id = m.user_id
    group by u.id, u.name order by bytes desc limit 10`;
  const [{ sample_day }] = await sql`select to_char(max(day), 'YYYY-MM-DD') as sample_day from storage_samples`;
  return c.json({ now: onlineNow(), sampleDay: sample_day, sampledAt: lastSampled(), today, days, active, countries, signupCountries, demo, storage, storageDays, biggestProjects, biggestUsers });
});

adminApi.get("/users", async (c) => {
  const rows = await sql`
    select u.id, u.name, u.email, ${ms("u.created_at")} as created_at, ${ms("u.last_active_at")} as last_active_at, ${ms("u.blocked_at")} as blocked_at,
      (select count(*) from project_members m where m.user_id = u.id and m.role = 'owner')::int as owned,
      (select count(*) from project_members m where m.user_id = u.id and m.role <> 'owner')::int as shared,
      (select coalesce(sum(s.bytes), 0)::float8 from (${latestSizes}) s join project_members m on m.project_id = s.project_id
        where m.user_id = u.id and m.role = 'owner') as bytes,
      (select coalesce(sum(s.quota_bytes), 0)::float8 from (${latestSizes}) s join project_members m on m.project_id = s.project_id
        where m.user_id = u.id and m.role = 'owner') as quota_bytes
    from users u
    where u.name ilike ${like(c.req.query("q"))} or u.email ilike ${like(c.req.query("q"))} or u.id = ${c.req.query("q") ?? ""}
    order by u.last_active_at desc nulls last, u.created_at desc limit 200`;
  const online = onlineUsers();
  return c.json({ rows: rows.map((r) => ({ ...r, online: online.has(r.id) })), sampledAt: lastSampled() });
});

adminApi.post("/users/:id/block", async (c) => {
  const id = c.req.param("id");
  const { blocked } = (await c.req.json().catch(() => ({}))) as { blocked?: unknown };
  if (typeof blocked !== "boolean") return c.json({ error: "blocked must be true or false" }, 400);
  if (id === c.get("user").id) return c.json({ error: "you can't block yourself" }, 400);
  const [row] = await sql`update users set blocked_at = ${blocked ? sql`now()` : null} where id = ${id} returning id`;
  if (!row) return c.json({ error: "not found" }, 404);
  if (blocked) closeConnections((_, userId) => userId === id);
  return c.body(null, 204);
});

adminApi.delete("/users/:id", async (c) => {
  const id = c.req.param("id");
  if (id === c.get("user").id) return c.json({ error: "you can't delete yourself" }, 400);
  const result = await deleteAccount(id);
  return result ? c.json(result) : c.json({ error: "not found" }, 404);
});

adminApi.get("/projects", async (c) => {
  const rows = await sql`
    select p.id, p.name, p.type, ${ms("p.created_at")} as created_at, ${ms("p.updated_at")} as updated_at, u.name as owner,
      (select count(*) from project_members m where m.project_id = p.id)::int as members,
      s.bytes::float8 as bytes, s.files,
      (select count(*) from compiles k where k.project_id = p.id and k.started_at > now() - interval '30 days')::int as compiles,
      (select count(*) from compiles k where k.project_id = p.id and not k.ok and k.started_at > now() - interval '30 days')::int as failed,
      (select extract(epoch from max(started_at))::float8 * 1000 from compiles k where k.project_id = p.id and not k.ok) as last_failure
    from projects p
    left join project_members o on o.project_id = p.id and o.role = 'owner' left join users u on u.id = o.user_id
    left join (${latestSizes}) s on s.project_id = p.id
    where p.name ilike ${like(c.req.query("q"))} or u.name ilike ${like(c.req.query("q"))}
    order by p.updated_at desc limit 200`;
  return c.json({ rows, sampledAt: lastSampled() });
});

// The template library: what is listed, who owns it, and the reports against it (reports never say who sent them)
adminApi.get("/templates", async (c) => {
  const rows = await sql`
    select t.project_id as id, t.name, t.type, t.listing, ${ms("t.updated_at")} as updated_at, u.name as owner,
      (select count(*) from projects k where k.template_of = t.project_id)::int as uses,
      coalesce((select json_agg(json_build_object('reason', r.reason, 'at', extract(epoch from r.created_at) * 1000) order by r.created_at desc)
        from template_reports r where r.project_id = t.project_id), '[]'::json) as reports
    from templates t
    join project_members o on o.project_id = t.project_id and o.role = 'owner' join users u on u.id = o.user_id
    where t.listing <> 'none'
    order by (select count(*) from template_reports r where r.project_id = t.project_id) desc, t.updated_at desc limit 200`;
  return c.json({ rows });
});

// Out of the library (the link keeps working for people who have it); the reports are settled with it
adminApi.post("/templates/:id/unlist", async (c) => {
  const id = c.req.param("id");
  const [row] = await sql`update templates set listing = 'none', listed_at = null where project_id = ${id} and listing <> 'none' returning project_id`;
  if (!row) return c.json({ error: "not found" }, 404);
  await sql`delete from template_reports where project_id = ${id}`;
  return c.body(null, 204);
});

adminApi.post("/templates/:id/dismiss", async (c) => {
  await sql`delete from template_reports where project_id = ${c.req.param("id")}`;
  return c.body(null, 204);
});
