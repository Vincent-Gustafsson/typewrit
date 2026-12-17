<script lang="ts">
  import type { ChartConfiguration } from 'chart.js';
  import Chart from './Chart.svelte';
  import { bytes, countryName, LOCALE } from './format';
  import { palettes } from './theme';
  import type { Overview } from './types';

  let { overview, theme }: { overview: Overview; theme: 'g10' | 'g100' } = $props();

  // The look follows Umami: bordered cards, one big number per metric, soft blue bars, quiet grid
  const pal = $derived(palettes[theme]);

  let range = $state(30);
  const ranges = [7, 30, 90];

  const days = $derived(overview.days.slice(-range));
  const before = $derived(overview.days.slice(-2 * range, -range));
  const sum = (list: typeof days, pick: (d: (typeof days)[number]) => number | null) => list.reduce((t, d) => t + (pick(d) ?? 0), 0);
  const mean = (list: typeof days, pick: (d: (typeof days)[number]) => number | null) => {
    const v = list.map(pick).filter((x): x is number => x != null);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  };
  const change = (now: number | null, prev: number | null) => (now == null || prev == null || prev === 0 || before.length < range ? null : Math.round(((now - prev) / prev) * 100));

  const dau = $derived(mean(days, (d) => d.active_users));
  const joined = $derived(sum(days, (d) => d.new_users));
  const compiles = $derived(sum(days, (d) => d.compiles));
  const failed = $derived(sum(days, (d) => d.compiles_failed));
  // The guest demo's LaTeX compiles (days without one have no row)
  const demoNow = $derived(overview.demo.filter((d) => days.some((x) => x.day === d.day)));
  const demoBefore = $derived(overview.demo.filter((d) => before.some((x) => x.day === d.day)));
  const demoSum = (list: typeof demoNow, k: 'compiles' | 'limited') => list.reduce((t, d) => t + d[k], 0);
  const metrics = $derived([
    { label: 'Daily active users', value: dau == null ? '–' : (Math.round(dau * 10) / 10).toString(), delta: change(dau, mean(before, (d) => d.active_users)), good: true, sub: `${overview.today.active} today` },
    { label: 'New users', value: String(joined), delta: change(joined, sum(before, (d) => d.new_users)), good: true, sub: `${overview.today.users} in total` },
    { label: 'Compiles', value: String(compiles), delta: change(compiles, sum(before, (d) => d.compiles)), good: true, sub: `${overview.today.compiles} today` },
    { label: 'Failed compiles', value: String(failed), delta: change(failed, sum(before, (d) => d.compiles_failed)), good: false, sub: compiles ? `${Math.round((failed / compiles) * 100)}% of compiles` : '' },
    { label: 'Demo compiles', value: String(demoSum(demoNow, 'compiles')), delta: change(demoSum(demoNow, 'compiles'), demoSum(demoBefore, 'compiles')), good: true,
      sub: `${overview.today.demo} today · ${demoSum(demoNow, 'limited')} refused` },
    { label: 'Templates in the library', value: String(overview.today.templates), delta: null, good: true, sub: `${overview.today.template_uses} ${overview.today.template_uses === 1 ? 'copy' : 'copies'} made` },
    { label: 'Template reports', value: String(overview.today.template_reports), delta: null, good: false,
      sub: `on ${overview.today.reported_templates} ${overview.today.reported_templates === 1 ? 'template' : 'templates'}` },
  ]);
  const used = $derived(overview.storage ? overview.storage.files_bytes + overview.storage.database_bytes : null);
  const timeFmt = new Intl.DateTimeFormat(LOCALE, { hour: '2-digit', minute: '2-digit' });
  const dayFmt = new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'short' });

  // A day as a local date (else the axis can say the day before)
  const at = (day: string) => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d); };
  const label = (day: string) => dayFmt.format(at(day));

  const axes = () => ({
    x: { grid: { display: false }, border: { display: false }, ticks: { color: pal.muted, maxRotation: 0, autoSkip: true, maxTicksLimit: 8 } },
    y: {
      beginAtZero: true, border: { display: false }, grid: { color: pal.grid },
      ticks: { color: pal.muted, maxTicksLimit: 6, precision: 0, callback: (v: string | number) => `${v}` },
    },
  });
  const common = $derived({
    responsive: true, maintainAspectRatio: false, animation: false as const,
    interaction: { mode: 'index' as const, intersect: false },
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: pal.card, titleColor: pal.text, bodyColor: pal.muted, borderColor: pal.border, borderWidth: 1,
        padding: 10, cornerRadius: 6, boxPadding: 4,
      },
    },
  });
  const people = $derived<ChartConfiguration>({
    type: 'bar',
    data: {
      labels: days.map((d) => label(d.day)),
      datasets: [
        { label: 'Active', data: days.map((d) => d.active_users), backgroundColor: pal.soft, borderRadius: 2, order: 2 },
        { label: 'Editing', data: days.map((d) => d.editors), backgroundColor: pal.blue, borderRadius: 2, order: 1 },
      ],
    },
    options: { ...common, datasets: { bar: { grouped: false, maxBarThickness: 28 } }, scales: axes() },
  });

  // Every finished day's total, and today's live count as the last point
  const totals = $derived([...days.filter((d) => d.users_total != null).map((d) => ({ label: label(d.day), n: d.users_total as number })), { label: 'Today', n: overview.today.users }]);
  const totalChart = $derived<ChartConfiguration>({
    type: 'line',
    data: {
      labels: totals.map((t) => t.label),
      datasets: [{ label: 'Users', data: totals.map((t) => t.n), borderColor: pal.blue, backgroundColor: pal.blue, borderWidth: 2, pointRadius: 0, pointHoverRadius: 4, tension: 0.3 }],
    },
    options: { ...common, scales: axes() },
  });

  const compileChart = $derived<ChartConfiguration>({
    type: 'bar',
    data: {
      labels: days.map((d) => label(d.day)),
      datasets: [
        { label: 'Succeeded', data: days.map((d) => d.compiles - d.compiles_failed), backgroundColor: pal.blue, borderRadius: 2 },
        { label: 'Failed', data: days.map((d) => d.compiles_failed), backgroundColor: pal.red, borderRadius: 2 },
      ],
    },
    options: { ...common, datasets: { bar: { maxBarThickness: 28 } }, scales: { x: { ...axes().x, stacked: true }, y: { ...axes().y, stacked: true } } },
  });

  const hasTimes = $derived(days.some((d) => d.compile_ms_p50 != null));
  const timeChart = $derived<ChartConfiguration>({
    type: 'line',
    data: {
      labels: days.map((d) => label(d.day)),
      datasets: [
        { label: 'Median', data: days.map((d) => (d.compile_ms_p50 == null ? null : d.compile_ms_p50 / 1000)), borderColor: pal.blue, backgroundColor: pal.blue, borderWidth: 2, pointRadius: 0, pointHoverRadius: 4, tension: 0.3, spanGaps: true },
        { label: '95th percentile', data: days.map((d) => (d.compile_ms_p95 == null ? null : d.compile_ms_p95 / 1000)), borderColor: pal.soft, backgroundColor: pal.soft, borderWidth: 2, pointRadius: 0, pointHoverRadius: 4, tension: 0.3, spanGaps: true },
      ],
    },
    options: { ...common, scales: { x: axes().x, y: { ...axes().y, ticks: { ...axes().y.ticks, precision: 1, callback: (v) => `${v} s` } } } },
  });

  const rolling = $derived<ChartConfiguration>({
    type: 'line',
    data: {
      datasets: (['week', 'month'] as const).map((p) => ({
        label: p === 'week' ? 'Weekly' : 'Monthly',
        data: overview.active.filter((a) => a.period === p).map((a) => ({ x: at(a.start).getTime(), y: a.users })),
        borderColor: p === 'week' ? pal.soft : pal.blue, backgroundColor: p === 'week' ? pal.soft : pal.blue,
        borderWidth: 2, pointRadius: 3, pointHoverRadius: 5, tension: 0.3,
      })),
    },
    options: {
      ...common,
      parsing: false,
      interaction: { mode: 'nearest' as const, intersect: false },
      plugins: { ...common.plugins, tooltip: { ...common.plugins.tooltip, callbacks: { title: (items) => dayFmt.format(items[0].parsed.x as number) } } },
      scales: { x: { type: 'linear', grid: { display: false }, border: { display: false }, ticks: { color: pal.muted, maxTicksLimit: 8, callback: (v) => dayFmt.format(v as number) } }, y: axes().y },
    },
  });

  const stored = $derived(overview.storageDays.slice(-range));
  const storageChart = $derived<ChartConfiguration>({
    type: 'line',
    data: {
      labels: stored.map((s) => label(s.day)),
      datasets: [
        { label: 'Files', data: stored.map((s) => s.files_bytes / 1024 ** 2), borderColor: pal.blue, backgroundColor: pal.blue, borderWidth: 2, pointRadius: 0, pointHoverRadius: 4, tension: 0.3 },
        { label: 'Database', data: stored.map((s) => s.database_bytes / 1024 ** 2), borderColor: pal.soft, backgroundColor: pal.soft, borderWidth: 2, pointRadius: 0, pointHoverRadius: 4, tension: 0.3 },
      ],
    },
    options: { ...common, scales: { x: axes().x, y: { ...axes().y, ticks: { ...axes().y.ticks, callback: (v) => `${v} MB` } } } },
  });

  const countries = (list: { country: string; users: number }[]) => list.slice(0, 10).map((c) => ({ label: countryName(c.country), sub: '', value: c.users, text: String(c.users) }));
  const biggestProjects = $derived(overview.biggestProjects.map((p) => ({ label: p.name, sub: `${p.owner ?? '–'} · ${p.files} ${p.files === 1 ? 'file' : 'files'}`, value: p.bytes, text: bytes(p.bytes) })));
  const biggestUsers = $derived(overview.biggestUsers.map((u) => ({ label: u.name, sub: `${u.projects} ${u.projects === 1 ? 'project' : 'projects'}`, value: u.bytes, text: bytes(u.bytes) })));
</script>

<div class="ov">
  <div class="bar">
    <span class="online"><i></i>{overview.now.people} online{overview.now.people ? ` in ${overview.now.projects} ${overview.now.projects === 1 ? 'project' : 'projects'}` : ''}</span>
    <div class="ranges" role="group" aria-label="Time range">
      {#each ranges as r}
        <button class:on={range === r} aria-pressed={range === r} onclick={() => (range = r)}>{r} days</button>
      {/each}
    </div>
  </div>

  <div class="metrics-box"><div class="metrics">
    {#each metrics as m}
      <div class="metric">
        <span class="label">{m.label}</span>
        <strong>{m.value}</strong>
        <span class="foot">
          {#if m.delta != null}
            <span class="badge" class:good={(m.delta >= 0) === m.good} class:bad={(m.delta >= 0) !== m.good && m.delta !== 0}>{m.delta >= 0 ? '↑' : '↓'} {Math.abs(m.delta)}%</span>
          {/if}
          {m.sub}
        </span>
      </div>
    {/each}
    <div class="metric">
      <span class="label">Storage</span>
      <strong>{bytes(used)}</strong>
      <span class="foot">{#if overview.storage}{bytes(overview.storage.volume_free_bytes)} free · as of {timeFmt.format(overview.storage.at)}{/if}</span>
    </div>
  </div></div>

  <section class="card">
    <header><h2>People per day</h2><span class="legend"><i class="soft"></i>Active<i></i>Editing</span></header>
    <Chart config={people} height={300} />
  </section>

  <div class="two">
    <section class="card">
      <header><h2>Compiles per day</h2><span class="legend"><i></i>Succeeded<i class="red"></i>Failed</span></header>
      <Chart config={compileChart} />
    </section>
    <section class="card">
      <header><h2>Compile time</h2><span class="legend"><i></i>Median<i class="soft"></i>95th percentile</span></header>
      {#if hasTimes}<Chart config={timeChart} />{:else}<p class="none">Nothing counted yet.</p>{/if}
    </section>
    <section class="card">
      <header><h2>Active users per week and month</h2><span class="legend"><i class="soft"></i>Weekly<i></i>Monthly</span></header>
      {#if overview.active.length}<Chart config={rolling} />{:else}<p class="none">Nothing counted yet.</p>{/if}
    </section>
    <section class="card">
      <header><h2>Total users</h2><span class="legend"><i></i>Accounts</span></header>
      <Chart config={totalChart} />
    </section>
    <section class="card">
      <header><h2>Storage</h2><span class="legend"><i></i>Files<i class="soft"></i>Database</span></header>
      {#if stored.length}<Chart config={storageChart} />{:else}<p class="none">Nothing counted yet.</p>{/if}
    </section>
  </div>

  {#snippet list(title: string, left: string, right: string, rows: { label: string; sub: string; value: number; text: string }[], note = '')}
    <section class="card">
      <header><h2>{title}</h2>{#if note}<span class="note">{note}</span>{/if}</header>
      <div class="rows">
        <div class="row head"><span>{left}</span><span>{right}</span></div>
        {#each rows as r}
          <div class="row" style:--w="{(r.value / Math.max(...rows.map((x) => x.value), 1)) * 100}%">
            <span class="name">{r.label}{#if r.sub}<small>{r.sub}</small>{/if}</span><span class="num">{r.text}</span>
          </div>
        {:else}<p class="none">Nothing counted yet.</p>{/each}
      </div>
    </section>
  {/snippet}

  <div class="two">
    {@render list('Active this month, by country', 'Country', 'Users', countries(overview.countries))}
    {@render list('Sign-ups by country', 'Country', 'Users', countries(overview.signupCountries), 'all time')}
    {@render list('Biggest projects', 'Project', 'Size', biggestProjects, overview.sampledAt ? `as of ${timeFmt.format(overview.sampledAt)}` : '')}
    {@render list('Biggest users', 'User', 'Size', biggestUsers, overview.sampledAt ? `as of ${timeFmt.format(overview.sampledAt)}` : '')}
  </div>
</div>

<style>
  .ov { display: flex; flex-direction: column; gap: 16px; margin-top: 24px; color: var(--text); }
  .bar { display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
  .online { display: inline-flex; align-items: center; gap: 8px; font-size: 14px; color: var(--muted); }
  .online i { width: 8px; height: 8px; border-radius: 50%; background: var(--green); }
  .ranges { display: inline-flex; border: 1px solid var(--border); border-radius: 6px; background: var(--card); overflow: hidden; }
  .ranges button { padding: 7px 14px; border: 0; background: none; font: inherit; font-size: 14px; color: var(--muted); cursor: pointer; }
  .ranges button + button { border-left: 1px solid var(--border); }
  .ranges button.on { color: var(--text); background: var(--soft); }
  .ranges button:hover:not(.on) { color: var(--text); }
  .ranges button:focus-visible { outline: 2px solid var(--blue); outline-offset: -2px; }

  /* The box clips the tiles' bottom and left lines at its edge, so a short last row leaves no hole */
  .metrics-box { border: 1px solid var(--border); border-radius: 8px; background: var(--card); overflow: hidden; }
  .metrics { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); margin: 0 0 -1px -1px; }
  .metric { display: flex; flex-direction: column; gap: 6px; padding: 20px 24px; background: var(--card); border-bottom: 1px solid var(--border); border-left: 1px solid var(--border); }
  .label { font-size: 14px; font-weight: 600; color: var(--muted); }
  .metric strong { font-size: 36px; font-weight: 600; line-height: 44px; }
  .foot { display: flex; align-items: center; gap: 8px; min-height: 24px; font-size: 12px; color: var(--muted); }
  .badge { padding: 2px 8px; border-radius: 4px; font-size: 12px; font-weight: 600; color: var(--muted); background: color-mix(in srgb, var(--muted) 14%, transparent); }
  .badge.good { color: var(--green); background: color-mix(in srgb, var(--green) 16%, transparent); }
  .badge.bad { color: var(--red); background: color-mix(in srgb, var(--red) 16%, transparent); }

  .two { display: grid; grid-template-columns: repeat(auto-fit, minmax(440px, 1fr)); gap: 16px; }
  .card { min-width: 0; padding: 20px 24px 16px; border: 1px solid var(--border); border-radius: 8px; background: var(--card); }
  header { display: flex; align-items: baseline; justify-content: space-between; gap: 16px; margin-bottom: 16px; }
  h2 { font-size: 16px; font-weight: 600; }
  .note { font-size: 12px; color: var(--muted); }
  .legend { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: var(--muted); }
  .legend i { width: 8px; height: 8px; border-radius: 50%; background: var(--blue); }
  .legend i + i, .legend i:not(:first-child) { margin-left: 8px; }
  .legend i.soft { background: var(--soft); }
  .legend i.red { background: var(--red); }
  .none { padding: 24px 0; font-size: 14px; color: var(--muted); }

  .rows { display: flex; flex-direction: column; gap: 2px; }
  .row { position: relative; display: flex; justify-content: space-between; gap: 16px; padding: 6px 8px; font-size: 14px; border-radius: 4px; }
  .row:not(.head)::before { content: ''; position: absolute; inset: 0 auto 0 0; width: var(--w); border-radius: 4px; background: var(--soft); opacity: 0.6; }
  .row > * { position: relative; }
  .head { font-size: 12px; font-weight: 600; color: var(--muted); }
  .name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .name small { margin-left: 8px; font-size: 12px; color: var(--muted); }
  .num { font-variant-numeric: tabular-nums; font-weight: 600; }
</style>
