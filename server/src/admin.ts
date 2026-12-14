import { rm } from "node:fs/promises";
import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { sql } from "./db/index.ts";
import type { Identity, User } from "./auth.ts";
import { closeConnections, onlineNow } from "./collab.ts";
import { projectDir } from "./files.ts";
import { TZ } from "./metrics.ts";

type Env = { Variables: { identity: Identity; user: User } };

export const adminApi = new Hono<Env>();

adminApi.use(
  "*",
  createMiddleware<Env>(async (c, next) => {
    if (!c.get("identity").admin) return c.json({ error: "admins only" }, 403);
    await next();
  }),
);

// Timestamps as milliseconds since 1970 (null stays null)
const ms = (column: string) => sql.unsafe(`(extract(epoch from ${column}) * 1000)::float8`);

const like = (q: string | undefined) => `%${(q ?? "").trim().replace(/[\\%_]/g, (m) => "\\" + m)}%`;

// The latest storage sample per project
const latestSizes = sql`
  select s.project_id, s.document_bytes + s.disk_bytes as bytes, s.files
  from storage_samples s where s.day = (select max(day) from storage_samples)`;

adminApi.get("/overview", async (c) => {
  const [today] = await sql`
    select
      (select count(distinct hash) from country_seen where period = 'day' and start = (now() at time zone ${TZ})::date)::int as active,
      (select count(*) from users where created_at >= date_trunc('day', now() at time zone ${TZ}) at time zone ${TZ})::int as signups,
      (select count(*) from compiles where started_at >= date_trunc('day', now() at time zone ${TZ}) at time zone ${TZ})::int as compiles,
      (select count(*) from compiles where not ok and started_at >= date_trunc('day', now() at time zone ${TZ}) at time zone ${TZ})::int as failed,
      (select count(*) from users)::int as users,
      (select count(*) from users where blocked_at is not null)::int as blocked,
      (select count(*) from projects)::int as projects`;
  const days = await sql`
    select to_char(day, 'YYYY-MM-DD') as day, active_users, new_users, editors, sessions, compiles, compiles_failed,
      compile_ms_p50, compile_ms_p95, session_minutes_p50
    from daily_stats where rolled_up_at is not null and day > (now() at time zone ${TZ})::date - 91 order by day`;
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
  const [storage] = await sql`
    select to_char(day, 'YYYY-MM-DD') as day, database_bytes::float8 as database_bytes, files_bytes::float8 as files_bytes,
      volume_bytes::float8 as volume_bytes, volume_free_bytes::float8 as volume_free_bytes
    from daily_stats where database_bytes is not null order by day desc limit 1`;
  const storageDays = await sql`
    select to_char(day, 'YYYY-MM-DD') as day, database_bytes::float8 as database_bytes, files_bytes::float8 as files_bytes
    from daily_stats where database_bytes is not null and day > (now() at time zone ${TZ})::date - 91 order by day`;
  const biggestProjects = await sql`
    select p.id, p.name, u.name as owner, s.bytes::float8 as bytes, s.files
    from (${latestSizes}) s join projects p on p.id = s.project_id
    left join project_members m on m.project_id = p.id and m.role = 'owner' left join users u on u.id = m.user_id
    order by s.bytes desc limit 10`;
  const biggestUsers = await sql`
    select u.id, u.name, sum(s.bytes)::float8 as bytes, count(*)::int as projects
    from (${latestSizes}) s join project_members m on m.project_id = s.project_id and m.role = 'owner' join users u on u.id = m.user_id
    group by u.id, u.name order by bytes desc limit 10`;
  return c.json({ now: onlineNow(), today, days, active, countries, signupCountries, storage: storage ?? null, storageDays, biggestProjects, biggestUsers });
});

adminApi.get("/users", async (c) => {
  const rows = await sql`
    select u.id, u.name, u.email, ${ms("u.created_at")} as created_at, ${ms("u.last_active_at")} as last_active_at, ${ms("u.blocked_at")} as blocked_at,
      (select count(*) from project_members m where m.user_id = u.id and m.role = 'owner')::int as owned,
      (select count(*) from project_members m where m.user_id = u.id and m.role <> 'owner')::int as shared,
      (select coalesce(sum(s.bytes), 0)::float8 from (${latestSizes}) s join project_members m on m.project_id = s.project_id
        where m.user_id = u.id and m.role = 'owner') as bytes
    from users u
    where u.name ilike ${like(c.req.query("q"))} or u.email ilike ${like(c.req.query("q"))} or u.id = ${c.req.query("q") ?? ""}
    order by u.last_active_at desc nulls last, u.created_at desc limit 200`;
  return c.json(rows);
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

// Deletes the user, the projects they own (files too) and their memberships. Their Keycloak account stays (for now).
adminApi.delete("/users/:id", async (c) => {
  const id = c.req.param("id");
  if (id === c.get("user").id) return c.json({ error: "you can't delete yourself" }, 400);
  const owned = (await sql`select project_id from project_members where user_id = ${id} and role = 'owner'`).map((r) => r.project_id as string);
  const [row] = await sql.begin(async (tx) => {
    if (owned.length) await tx`delete from projects where id in ${tx(owned)}`;
    return tx`delete from users where id = ${id} returning id`;
  });
  if (!row) return c.json({ error: "not found" }, 404);
  closeConnections((projectId, userId) => userId === id || owned.includes(projectId));
  for (const p of owned) await rm(projectDir(p), { recursive: true, force: true });
  return c.body(null, 204);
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
  return c.json(rows);
});
