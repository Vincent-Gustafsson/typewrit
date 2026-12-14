<script lang="ts">
  import { onDestroy } from 'svelte';
  import {
    Tabs, Tab, TabContent, Search, DataTable, DataTableSkeleton, OverflowMenu, OverflowMenuItem, Modal, InlineNotification, Tag,
  } from 'carbon-components-svelte';
  import { LineChart, BarChartStacked, BarChartSimple } from '@carbon/charts-svelte';
  import '@carbon/charts-svelte/styles.css';
  import { api, json } from '../lib/api';

  export let theme: 'g10' | 'g100';
  export let me: string; // your user id: you can't block or delete yourself

  type Day = {
    day: string; active_users: number | null; new_users: number; editors: number; sessions: number;
    compiles: number; compiles_failed: number; compile_ms_p50: number | null; compile_ms_p95: number | null;
  };
  type Overview = {
    now: { connections: number; people: number; projects: number };
    today: { active: number; signups: number; compiles: number; failed: number; users: number; blocked: number; projects: number };
    days: Day[];
    active: { period: 'week' | 'month'; start: string; users: number }[];
    countries: { country: string; users: number }[];
    signupCountries: { country: string; users: number }[];
    storage: { day: string; database_bytes: number; files_bytes: number; volume_bytes: number; volume_free_bytes: number } | null;
    storageDays: { day: string; database_bytes: number; files_bytes: number }[];
    biggestProjects: { id: string; name: string; owner: string | null; bytes: number; files: number }[];
    biggestUsers: { id: string; name: string; bytes: number; projects: number }[];
  };
  type UserRow = {
    id: string; name: string; email: string | null; created_at: number; last_active_at: number | null; blocked_at: number | null;
    owned: number; shared: number; bytes: number;
  };
  type ProjectRow = {
    id: string; name: string; type: string; created_at: number; updated_at: number; owner: string | null; members: number;
    bytes: number | null; files: number | null; compiles: number; failed: number; last_failure: number | null;
  };

  const tabs = ['overview', 'users', 'projects'];
  let selected = Math.max(0, tabs.indexOf(location.hash.slice(1)));
  $: history.replaceState(null, '', selected ? `#${tabs[selected]}` : location.pathname);

  let error = '';
  const fail = (e: unknown) => (error = (e as Error).message);

  // Overview, refreshed every 30 s while open
  let overview: Overview | undefined;
  const loadOverview = () => api<Overview>('/admin/overview').then((o) => (overview = o), fail);
  loadOverview();
  const timer = setInterval(() => selected === 0 && loadOverview(), 30_000);
  onDestroy(() => clearInterval(timer));

  let users: UserRow[] | undefined;
  let userQuery = '';
  let userTimer: ReturnType<typeof setTimeout>;
  const loadUsers = () => api<UserRow[]>(`/admin/users?q=${encodeURIComponent(userQuery)}`).then((u) => (users = u), fail);
  $: if (selected === 1 && !users) loadUsers();
  function searchUsers() { clearTimeout(userTimer); userTimer = setTimeout(loadUsers, 250); }

  let projects: ProjectRow[] | undefined;
  let projectQuery = '';
  let projectTimer: ReturnType<typeof setTimeout>;
  const loadProjects = () => api<ProjectRow[]>(`/admin/projects?q=${encodeURIComponent(projectQuery)}`).then((p) => (projects = p), fail);
  $: if (selected === 2 && !projects) loadProjects();
  function searchProjects() { clearTimeout(projectTimer); projectTimer = setTimeout(loadProjects, 250); }

  async function block(u: UserRow, blocked: boolean) {
    try {
      await api(`/admin/users/${u.id}/block`, json('POST', { blocked }));
      await loadUsers();
    } catch (e) { fail(e); }
  }
  let deleting: UserRow | undefined;
  async function remove() {
    const u = deleting!;
    deleting = undefined;
    try {
      const r = await api<{ keycloak: boolean }>(`/admin/users/${u.id}`, { method: 'DELETE' });
      if (!r.keycloak) error = `${u.name} is deleted here, but their Keycloak user couldn't be deleted (see the server log).`;
      await loadUsers();
      projects = undefined;
    } catch (e) { fail(e); }
  }

  // Formatting
  function bytes(n: number | null | undefined) {
    if (n == null) return '–';
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    let i = 0;
    while (n >= 1024 && i < units.length - 1) { n /= 1024; i++; }
    return `${n < 10 && i ? n.toFixed(1) : Math.round(n)} ${units[i]}`;
  }
  // English with day-month order and a 24-hour clock (13 Dec 2026, 14:05), in the browser's time zone
  const LOCALE = 'en-GB';
  const dateFmt = new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'short', year: 'numeric' });
  const dayFmt = new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'short' });
  const date = (ms: number | null) => (ms == null ? '–' : dateFmt.format(ms));
  function ago(ms: number | null) {
    if (ms == null) return 'never';
    const min = (Date.now() - ms) / 60_000;
    if (min < 2) return 'just now';
    if (min < 60) return `${Math.round(min)} min ago`;
    if (min < 48 * 60) return `${Math.round(min / 60)} h ago`;
    return date(ms);
  }
  const regions = new Intl.DisplayNames([LOCALE], { type: 'region' });
  const countryName = (code: string) => {
    if (code === 'XX') return 'Unknown';
    if (code === 'T1') return 'Tor';
    try { return regions.of(code) ?? code; } catch { return code; }
  };
  const typeName: Record<string, string> = { latex: 'LaTeX', typst: 'Typst', markdown: 'Markdown' };

  // Charts
  // Carbon Charts checks these at runtime; its option types want enums for plain strings
  const base = (theme: string, title: string, left: string, extra: object = {}): any => ({
    title, theme, height: '280px', toolbar: { enabled: false }, animations: false, locale: { code: LOCALE },
    legend: { alignment: 'left' },
    axes: { bottom: { mapsTo: 'date', scaleType: 'time', ticks: { formatter: (d: Date) => dayFmt.format(d) } }, left: { mapsTo: 'value', title: left } },
    ...extra,
  });
  // A UTC day drawn as that date in local time (else the axis says 1:00 AM)
  const at = (day: string) => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d); };
  $: days = overview?.days ?? [];
  $: activeData = days.flatMap((d) => [
    ...(d.active_users == null ? [] : [{ group: 'Active users', date: at(d.day), value: d.active_users }]),
    { group: 'Editing', date: at(d.day), value: d.editors },
    { group: 'New users', date: at(d.day), value: d.new_users },
  ]);
  $: periodData = (overview?.active ?? []).map((a) => ({ group: a.period === 'week' ? 'Weekly' : 'Monthly', date: at(a.start), value: a.users }));
  $: compileData = days.flatMap((d) => [
    { group: 'Succeeded', date: at(d.day), value: d.compiles - d.compiles_failed },
    { group: 'Failed', date: at(d.day), value: d.compiles_failed },
  ]);
  $: timeData = days.flatMap((d) =>
    d.compile_ms_p50 == null ? [] : [
      { group: 'Median', date: at(d.day), value: d.compile_ms_p50 / 1000 },
      { group: '95th percentile', date: at(d.day), value: (d.compile_ms_p95 ?? 0) / 1000 },
    ]);
  $: storageData = (overview?.storageDays ?? []).flatMap((s) => [
    { group: 'Database', date: at(s.day), value: s.database_bytes / 1024 ** 2 },
    { group: 'Files', date: at(s.day), value: s.files_bytes / 1024 ** 2 },
  ]);
  const countryBars = (list: { country: string; users: number }[]) =>
    list.slice(0, 12).map((c) => ({ group: countryName(c.country), value: c.users }));
  const barsOptions = (theme: string, title: string): any => ({
    title, theme, height: '280px', toolbar: { enabled: false }, animations: false, locale: { code: LOCALE }, legend: { enabled: false },
    axes: { left: { mapsTo: 'group', scaleType: 'labels' }, bottom: { mapsTo: 'value', title: 'Users' } },
  });

  // typewrit's own data; the disk it lives on is shared with everything else on the machine
  $: used = overview?.storage ? overview.storage.files_bytes + overview.storage.database_bytes : null;
  $: week = overview?.active.filter((a) => a.period === 'week').at(-1)?.users ?? 0;
  $: month = overview?.active.filter((a) => a.period === 'month').at(-1)?.users ?? 0;

  const userHeaders = [
    { key: 'name', value: 'Name' }, { key: 'created_at', value: 'Joined' }, { key: 'last_active_at', value: 'Last active' },
    { key: 'owned', value: 'Projects' }, { key: 'bytes', value: 'Storage' }, { key: 'actions', empty: true, sort: false },
  ] as const;
  const projectHeaders = [
    { key: 'name', value: 'Project' }, { key: 'owner', value: 'Owner' }, { key: 'members', value: 'People' },
    { key: 'bytes', value: 'Size' }, { key: 'compiles', value: 'Compiles (30 days)' }, { key: 'last_failure', value: 'Last failed compile' },
    { key: 'updated_at', value: 'Last edited' },
  ] as const;
</script>

<div class="admin">
  <h1>Admin</h1>
  {#if error}
    <InlineNotification kind="error" lowContrast title="Something went wrong" subtitle={error} on:close={() => (error = '')} />
  {/if}

  <Tabs bind:selected>
    <Tab label="Overview" />
    <Tab label="Users" />
    <Tab label="Projects" />
    <svelte:fragment slot="content">
      <TabContent>
        {#if overview}
          <div class="tiles">
            <div class="tile"><span>Online now</span><strong>{overview.now.people}</strong><small>in {overview.now.projects} {overview.now.projects === 1 ? 'project' : 'projects'}</small></div>
            <div class="tile"><span>Active today</span><strong>{overview.today.active}</strong><small>{week} this week · {month} this month</small></div>
            <div class="tile"><span>Users</span><strong>{overview.today.users}</strong><small>{overview.today.signups} new today{overview.today.blocked ? ` · ${overview.today.blocked} blocked` : ''}</small></div>
            <div class="tile"><span>Projects</span><strong>{overview.today.projects}</strong><small>&nbsp;</small></div>
            <div class="tile"><span>Compiles today</span><strong>{overview.today.compiles}</strong><small>{overview.today.failed} failed</small></div>
            <div class="tile"><span>Storage</span><strong>{bytes(used)}</strong><small>{overview.storage ? `${bytes(overview.storage.files_bytes)} files · ${bytes(overview.storage.database_bytes)} database` : 'not sampled yet'}</small>{#if overview.storage}<small>{bytes(overview.storage.volume_free_bytes)} free on the disk</small>{/if}</div>
          </div>


          <div class="charts">
            <div class="chart"><LineChart data={activeData} options={base(theme, 'People per day', 'People', { curve: 'curveMonotoneX' })} /></div>
            <div class="chart"><LineChart data={periodData} options={base(theme, 'Active users per week and month', 'People', { points: { enabled: true } })} /></div>
            <div class="chart"><BarChartStacked data={compileData} options={base(theme, 'Compiles per day', 'Compiles')} /></div>
            <div class="chart">{#if timeData.length}<LineChart data={timeData} options={base(theme, 'Compile time', 'Seconds', { curve: 'curveMonotoneX' })} />{:else}<div class="chart-empty"><h3>Compile time</h3><p>Nothing counted yet.</p></div>{/if}</div>
            <div class="chart">{#if countryBars(overview.countries).length}<BarChartSimple data={countryBars(overview.countries)} options={barsOptions(theme, 'Active this month, by country')} />{:else}<div class="chart-empty"><h3>Active this month, by country</h3><p>Nothing counted yet.</p></div>{/if}</div>
            <div class="chart">{#if countryBars(overview.signupCountries).length}<BarChartSimple data={countryBars(overview.signupCountries)} options={barsOptions(theme, 'Sign-ups by country (all time)')} />{:else}<div class="chart-empty"><h3>Sign-ups by country (all time)</h3><p>Nothing counted yet.</p></div>{/if}</div>
            <div class="chart">{#if storageData.length}<LineChart data={storageData} options={base(theme, 'Storage', 'MB', { curve: 'curveMonotoneX' })} />{:else}<div class="chart-empty"><h3>Storage</h3><p>Nothing counted yet.</p></div>{/if}</div>
          </div>

          <div class="lists">
            <section class="block">
              <h2>Biggest projects</h2>
              {#each overview.biggestProjects as p}
                <div class="row"><span>{p.name} <small>{p.owner ?? '–'} · {p.files} {p.files === 1 ? 'file' : 'files'}</small></span><span>{bytes(p.bytes)}</span></div>
              {:else}<p class="empty">No sample yet.</p>{/each}
            </section>
            <section class="block">
              <h2>Biggest users</h2>
              {#each overview.biggestUsers as u}
                <div class="row"><span>{u.name} <small>{u.projects} {u.projects === 1 ? 'project' : 'projects'}</small></span><span>{bytes(u.bytes)}</span></div>
              {:else}<p class="empty">No sample yet.</p>{/each}
            </section>
          </div>
        {:else if !error}
          <DataTableSkeleton showHeader={false} showToolbar={false} columns={3} rows={3} />
        {/if}
      </TabContent>

      <TabContent>
        <div class="search"><Search size="lg" placeholder="Search by name or email" bind:value={userQuery} on:input={searchUsers} on:clear={searchUsers} /></div>
        <div class="block users">
          {#if users}
            <DataTable sortable headers={userHeaders} rows={users}>
              <svelte:fragment slot="cell" let:cell let:row>
                {#if cell.key === 'name'}
                  <div class="name">{row.name} {#if row.blocked_at}<Tag size="sm" type="red">Blocked</Tag>{/if}</div>
                  <div class="sub">{row.email ?? ''}</div>
                {:else if cell.key === 'created_at'}{date(cell.value)}
                {:else if cell.key === 'last_active_at'}{ago(cell.value)}
                {:else if cell.key === 'owned'}{row.owned} own{row.shared ? ` · ${row.shared} shared` : ''}
                {:else if cell.key === 'bytes'}{bytes(cell.value)}
                {:else if cell.key === 'actions'}
                  {#if row.id !== me}
                    <OverflowMenu flipped iconDescription="Actions">
                      <OverflowMenuItem text={row.blocked_at ? 'Unblock' : 'Block'} on:click={() => block(row as UserRow, !row.blocked_at)} />
                      <OverflowMenuItem danger text="Delete" on:click={() => (deleting = row as UserRow)} />
                    </OverflowMenu>
                  {/if}
                {:else}{cell.value}{/if}
              </svelte:fragment>
            </DataTable>
            {#if !users.length}<p class="empty">Nobody matches.</p>{/if}
          {:else if !error}
            <DataTableSkeleton showHeader={false} showToolbar={false} columns={5} rows={4} />
          {/if}
        </div>
      </TabContent>

      <TabContent>
        <div class="search"><Search size="lg" placeholder="Search by project or owner" bind:value={projectQuery} on:input={searchProjects} on:clear={searchProjects} /></div>
        <div class="block">
          {#if projects}
            <DataTable sortable headers={projectHeaders} rows={projects}>
              <svelte:fragment slot="cell" let:cell let:row>
                {#if cell.key === 'name'}
                  <div class="name">{row.name}</div>
                  <div class="sub">{typeName[row.type] ?? row.type}</div>
                {:else if cell.key === 'owner'}{cell.value ?? '–'}
                {:else if cell.key === 'bytes'}{bytes(cell.value)}{#if row.files != null}<div class="sub">{row.files} {row.files === 1 ? 'file' : 'files'}</div>{/if}
                {:else if cell.key === 'compiles'}{row.type === 'latex' ? `${row.compiles}${row.failed ? ` · ${row.failed} failed` : ''}` : '–'}
                {:else if cell.key === 'last_failure'}{row.type === 'latex' ? ago(cell.value) : '–'}
                {:else if cell.key === 'updated_at'}{ago(cell.value)}
                {:else}{cell.value}{/if}
              </svelte:fragment>
            </DataTable>
            {#if !projects.length}<p class="empty">Nothing matches.</p>{/if}
          {:else if !error}
            <DataTableSkeleton showHeader={false} showToolbar={false} columns={6} rows={4} />
          {/if}
        </div>
      </TabContent>
    </svelte:fragment>
  </Tabs>
</div>

<Modal
  danger
  open={!!deleting}
  modalHeading={deleting ? `Delete ${deleting.name}?` : ''}
  primaryButtonText="Delete"
  secondaryButtonText="Cancel"
  on:click:button--secondary={() => (deleting = undefined)}
  on:close={() => (deleting = undefined)}
  on:submit={remove}
>
  {#if deleting}
    <p>
      This deletes their account, the {deleting.owned} {deleting.owned === 1 ? 'project' : 'projects'} they own (with every file in them)
      and their place in projects shared with them. It can't be undone.
    </p>
    <p class="modal-note">Their Keycloak user is deleted too. Logging in again with the same Google or GitHub account would start a new, empty account: block them instead to keep them out.</p>
  {/if}
</Modal>

<style>
  .admin { max-width: 1312px; margin: 0 auto; padding: 32px 16px 48px; display: flex; flex-direction: column; gap: 24px; }
  h1 { font-size: 32px; font-weight: 300; line-height: 40px; }
  h2 { font-size: 16px; font-weight: 600; padding: 16px; }
  .admin :global(.bx--tab-content) { padding: 0; }
  .chart-empty h3 { font-size: 16px; font-weight: 600; }
  .chart-empty p { margin-top: 16px; color: var(--cds-text-secondary); }

  .tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 16px; margin: 24px 0 16px; }
  .tile { display: flex; flex-direction: column; gap: 4px; padding: 16px; background: var(--cds-background); box-shadow: var(--surface-shadow); }
  .tile span { font-size: 12px; color: var(--cds-text-secondary); }
  .tile strong { font-size: 32px; font-weight: 300; line-height: 40px; }
  .tile small { font-size: 12px; color: var(--cds-text-helper); }

  .charts { display: grid; grid-template-columns: repeat(auto-fill, minmax(560px, 1fr)); gap: 16px; }
  .chart { padding: 16px; background: var(--cds-background); box-shadow: var(--surface-shadow); min-width: 0; }

  .lists { display: grid; grid-template-columns: repeat(auto-fill, minmax(400px, 1fr)); gap: 16px; margin-top: 16px; }
  .row { display: flex; justify-content: space-between; gap: 16px; padding: 12px 16px; border-top: 1px solid var(--cds-border-subtle-01); }
  .row small { margin-left: 8px; color: var(--cds-text-helper); font-size: 12px; }
  .empty { padding: 16px; color: var(--cds-text-secondary); }

  .search { margin: 24px 0; max-width: 400px; }
  .search :global(.bx--search-input) { background: var(--cds-layer-01); }
  .block { background: var(--cds-background); box-shadow: var(--surface-shadow); overflow-x: auto; }
  .block :global(.bx--data-table-container) { padding: 0; background: none; min-width: 760px; }
  .block :global(.bx--data-table), .block :global(.bx--data-table thead), .block :global(.bx--data-table tbody) { background: none; }
  .block :global(.bx--data-table thead tr th) { background: none; height: 48px; border-bottom: 1px solid var(--cds-border-subtle-01); }
  .block :global(.bx--data-table thead .bx--table-sort) { background: none; height: 48px; font-weight: 600; }
  .block :global(.bx--data-table tbody tr) { background: none; }
  .block :global(.bx--data-table tbody tr td) {
    background: none; padding: 16px; vertical-align: top; border-top: 1px solid var(--cds-border-subtle-01); border-bottom: 0;
    color: var(--cds-text-secondary);
  }
  .block :global(.bx--data-table tbody tr:hover td) { background: var(--cds-layer-01); }
  .users :global(.bx--data-table tbody tr td:last-child) { padding: 0; text-align: right; }
  .block :global(.bx--overflow-menu) { width: 48px; height: 48px; }
  .name { font-weight: 600; color: var(--cds-text-primary); overflow-wrap: anywhere; display: flex; align-items: center; gap: 8px; }
  .sub { margin-top: 4px; font-size: 12px; color: var(--cds-text-helper); }
  .modal-note { margin-top: 16px; color: var(--cds-text-secondary); }
</style>
