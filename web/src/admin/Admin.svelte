<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { Modal } from 'carbon-components-svelte';
  import { api, json } from '../lib/api';
  import Overview from './Overview.svelte';
  import { bytes, LOCALE } from './format';
  import type { Overview as OverviewData } from './types';
  import { palettes } from './theme';

  export let theme: 'g10' | 'g100';
  export let me: string; // can't block or delete themselves

  $: pal = palettes[theme];

  type UserRow = {
    id: string; name: string; email: string | null; created_at: number; last_active_at: number | null; blocked_at: number | null;
    owned: number; shared: number; bytes: number; quota_bytes: number; online: boolean;
  };
  type ProjectRow = {
    id: string; name: string; type: string; created_at: number; updated_at: number; owner: string | null; members: number;
    bytes: number | null; files: number | null; compiles: number; failed: number; last_failure: number | null;
  };

  const tabs = ['overview', 'users', 'projects', 'templates'];
  let selected = Math.max(0, tabs.indexOf(location.hash.slice(1)));
  let mounted = false;
  onMount(() => (mounted = true));
  $: if (mounted) goto(selected ? `#${tabs[selected]}` : location.pathname, { state: {}, shallow: true, replace: true });

  let error = '';
  const fail = (e: unknown) => (error = (e as Error).message);

  let overview: OverviewData | undefined;
  const loadOverview = () => api<OverviewData>('/admin/overview').then((o) => (overview = o), fail);
  loadOverview();
  const timer = setInterval(() => selected === 0 && loadOverview(), 30_000);
  onDestroy(() => clearInterval(timer));

  // The storage figures come from a sample taken every 10 minutes
  let sampledAt: number | null = null;
  const timeFmt = new Intl.DateTimeFormat(LOCALE, { hour: '2-digit', minute: '2-digit' });
  let users: UserRow[] | undefined;
  let userQuery = '';
  let userTimer: ReturnType<typeof setTimeout>;
  const loadUsers = () => api<{ rows: UserRow[]; sampledAt: number | null }>(`/admin/users?q=${encodeURIComponent(userQuery)}`).then((u) => ((users = u.rows), (sampledAt = u.sampledAt)), fail);
  $: if (selected === 1 && !users) loadUsers();
  function searchUsers() { clearTimeout(userTimer); userTimer = setTimeout(loadUsers, 250); }

  let projects: ProjectRow[] | undefined;
  let projectQuery = '';
  let projectTimer: ReturnType<typeof setTimeout>;
  const loadProjects = () => api<{ rows: ProjectRow[]; sampledAt: number | null }>(`/admin/projects?q=${encodeURIComponent(projectQuery)}`).then((p) => ((projects = p.rows), (sampledAt = p.sampledAt)), fail);
  $: if (selected === 2 && !projects) loadProjects();
  function searchProjects() { clearTimeout(projectTimer); projectTimer = setTimeout(loadProjects, 250); }

  type TemplateRow = { id: string; name: string; type: string; listing: string; updated_at: number; owner: string; uses: number; reports: { reason: string; at: number }[] };
  let templates: TemplateRow[] | undefined;
  const loadTemplates = () => api<{ rows: TemplateRow[] }>('/admin/templates').then((t) => (templates = t.rows), fail);
  $: if (selected === 3 && !templates) loadTemplates();
  async function templateAction(t: TemplateRow, what: 'unlist' | 'dismiss') {
    try {
      await api(`/admin/templates/${t.id}/${what}`, { method: 'POST' });
      await loadTemplates();
    } catch (e) { fail(e); }
  }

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
      const r = await api<{ keycloak: string }>(`/admin/users/${u.id}`, { method: 'DELETE' });
      if (r.keycloak !== 'deleted') error = `${u.name} is deleted here, but not in Keycloak (${r.keycloak}).`;
      await loadUsers();
      projects = undefined;
    } catch (e) { fail(e); }
  }

  // 13 Dec 2026, 14:05 in the browser's time zone
  const dateFmt = new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'short', year: 'numeric' });
  const date = (ms: number | null) => (ms == null ? '–' : dateFmt.format(ms));
  function ago(ms: number | null) {
    if (ms == null) return 'never';
    const min = (Date.now() - ms) / 60_000;
    if (min < 2) return 'just now';
    if (min < 60) return `${Math.round(min)} min ago`;
    if (min < 48 * 60) return `${Math.round(min / 60)} h ago`;
    return date(ms);
  }
  const typeName: Record<string, string> = { latex: 'LaTeX', typst: 'Typst', markdown: 'Markdown' };

  type Column = { key: string; label: string; sortable?: boolean; right?: boolean };
  const userColumns: Column[] = [
    { key: 'name', label: 'Name' }, { key: 'created_at', label: 'Joined' }, { key: 'last_active_at', label: 'Last active' },
    { key: 'owned', label: 'Projects' }, { key: 'quota_bytes', label: 'Quota use' }, { key: 'bytes', label: 'On disk' }, { key: 'actions', label: '', sortable: false },
  ];
  const projectColumns: Column[] = [
    { key: 'name', label: 'Project' }, { key: 'owner', label: 'Owner' }, { key: 'members', label: 'People' },
    { key: 'bytes', label: 'Size' }, { key: 'compiles', label: 'Compiles (30 days)' }, { key: 'last_failure', label: 'Last failed compile' },
    { key: 'updated_at', label: 'Last edited' },
  ];

  // Click a heading to sort; empty values always last
  let sort: Record<'users' | 'projects', { key: string; dir: 1 | -1 }> = { users: { key: 'last_active_at', dir: -1 }, projects: { key: 'updated_at', dir: -1 } };
  function sortBy(table: 'users' | 'projects', key: string) {
    const s = sort[table];
    sort = { ...sort, [table]: { key, dir: s.key === key ? (-s.dir as 1 | -1) : key === 'name' || key === 'owner' ? 1 : -1 } };
  }
  function ordered<T extends Record<string, any>>(rows: T[], { key, dir }: { key: string; dir: 1 | -1 }) {
    return [...rows].sort((a, b) => {
      const x = a[key] ?? null, y = b[key] ?? null;
      if (x == null || y == null) return x == null ? (y == null ? 0 : 1) : -1;
      return (typeof x === 'string' ? x.localeCompare(y) : x - y) * dir;
    });
  }
  $: userRows = users ? ordered(users, sort.users) : [];
  $: projectRows = projects ? ordered(projects, sort.projects) : [];

  // The row menu (Block / Delete)
  let menuFor: string | undefined;
  function menuKey(e: KeyboardEvent) { if (e.key === 'Escape') menuFor = undefined; }
</script>

<svelte:window on:click={() => (menuFor = undefined)} on:keydown={menuKey} />

<div class="admin" style:--text={pal.text} style:--muted={pal.muted} style:--card={pal.card} style:--border={pal.border} style:--hover={pal.hover}
  style:--blue={pal.blue} style:--soft={pal.soft} style:--red={pal.red} style:--green={pal.green}>
  <h1>Admin</h1>
  {#if error}
    <div class="notice" role="alert"><span><strong>Something went wrong</strong> {error}</span><button aria-label="Close" on:click={() => (error = '')}>×</button></div>
  {/if}

  <div class="tabs" role="tablist" aria-label="Admin">
    {#each ['Overview', 'Users', 'Projects', 'Templates'] as label, i}
      <button role="tab" aria-selected={selected === i} class:on={selected === i} on:click={() => (selected = i)}>{label}</button>
    {/each}
  </div>

  {#if selected === 0}
    {#if overview}
      <Overview {overview} {theme} />
    {:else if !error}
      <div class="skeleton" aria-hidden="true"><i></i><i></i><i></i></div>
    {/if}

  {:else if selected === 1}
    <div class="tools"><input class="search" type="search" placeholder="Search by name or email" aria-label="Search users" bind:value={userQuery} on:input={searchUsers} />{#if sampledAt}<span class="asof">Storage as of {timeFmt.format(sampledAt)}</span>{/if}</div>
    <div class="card">
      {#if users}
        <div class="scroll">
          <table>
            <thead><tr>
              {#each userColumns as c}
                <th aria-sort={sort.users.key === c.key ? (sort.users.dir === 1 ? 'ascending' : 'descending') : undefined}>
                  {#if c.sortable === false}<span class="sr">Actions</span>{:else}
                    <button on:click={() => sortBy('users', c.key)}>{c.label}{#if sort.users.key === c.key}<span aria-hidden="true">{sort.users.dir === 1 ? ' ↑' : ' ↓'}</span>{/if}</button>
                  {/if}
                </th>
              {/each}
            </tr></thead>
            <tbody>
              {#each userRows as row (row.id)}
                <tr>
                  <td><div class="name">{row.name}{#if row.blocked_at}<span class="tag">Blocked</span>{/if}</div><div class="sub">{row.email ?? ''}</div></td>
                  <td>{date(row.created_at)}</td>
                  <td>{#if row.online}<span class="live" title="Has an editor open right now"><i></i>Online</span>{:else}{ago(row.last_active_at)}{/if}</td>
                  <td>{row.owned} own{row.shared ? ` · ${row.shared} shared` : ''}</td>
                  <td>{bytes(row.quota_bytes)}</td>
                  <td>{bytes(row.bytes)}</td>
                  <td class="act">
                    {#if row.id !== me}
                      <div class="menu">
                        <button class="dots" aria-label="Actions for {row.name}" aria-haspopup="menu" aria-expanded={menuFor === row.id}
                          on:click|stopPropagation={() => (menuFor = menuFor === row.id ? undefined : row.id)}>⋯</button>
                        {#if menuFor === row.id}
                          <div class="pop" role="menu">
                            <button role="menuitem" on:click={() => { menuFor = undefined; block(row, !row.blocked_at); }}>{row.blocked_at ? 'Unblock' : 'Block'}</button>
                            <button role="menuitem" class="danger" on:click={() => { menuFor = undefined; deleting = row; }}>Delete</button>
                          </div>
                        {/if}
                      </div>
                    {/if}
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
        {#if !users.length}<p class="empty">Nobody matches.</p>{/if}
      {:else if !error}
        <div class="skeleton" aria-hidden="true"><i></i><i></i><i></i></div>
      {/if}
    </div>

  {:else if selected === 2}
    <div class="tools"><input class="search" type="search" placeholder="Search by project or owner" aria-label="Search projects" bind:value={projectQuery} on:input={searchProjects} />{#if sampledAt}<span class="asof">Size as of {timeFmt.format(sampledAt)}</span>{/if}</div>
    <div class="card">
      {#if projects}
        <div class="scroll">
          <table>
            <thead><tr>
              {#each projectColumns as c}
                <th aria-sort={sort.projects.key === c.key ? (sort.projects.dir === 1 ? 'ascending' : 'descending') : undefined}>
                  <button on:click={() => sortBy('projects', c.key)}>{c.label}{#if sort.projects.key === c.key}<span aria-hidden="true">{sort.projects.dir === 1 ? ' ↑' : ' ↓'}</span>{/if}</button>
                </th>
              {/each}
            </tr></thead>
            <tbody>
              {#each projectRows as row (row.id)}
                <tr>
                  <td><div class="name">{row.name}</div><div class="sub">{typeName[row.type] ?? row.type}</div></td>
                  <td>{row.owner ?? '–'}</td>
                  <td>{row.members}</td>
                  <td>{bytes(row.bytes)}{#if row.files != null}<div class="sub">{row.files} {row.files === 1 ? 'file' : 'files'}</div>{/if}</td>
                  <td>{row.type === 'latex' ? `${row.compiles}${row.failed ? ` · ${row.failed} failed` : ''}` : '–'}</td>
                  <td>{row.type === 'latex' ? ago(row.last_failure) : '–'}</td>
                  <td>{ago(row.updated_at)}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
        {#if !projects.length}<p class="empty">Nothing matches.</p>{/if}
      {:else if !error}
        <div class="skeleton" aria-hidden="true"><i></i><i></i><i></i></div>
      {/if}
    </div>
  {:else}
    {#if templates}
      <div class="metrics">
        <div class="metric"><span class="label">In the library</span><strong>{templates.length}</strong><span class="foot">{templates.reduce((n, t) => n + t.uses, 0)} {templates.reduce((n, t) => n + t.uses, 0) === 1 ? 'use' : 'uses'} in total</span></div>
        <div class="metric"><span class="label">Reports</span><strong>{templates.reduce((n, t) => n + t.reports.length, 0)}</strong><span class="foot">on {templates.filter((t) => t.reports.length).length} {templates.filter((t) => t.reports.length).length === 1 ? 'template' : 'templates'}</span></div>
      </div>
    {/if}
    <div class="card" style="margin-top: 16px">
      {#if templates}
        <div class="scroll">
          <table>
            <thead><tr><th><span class="th">Template</span></th><th><span class="th">Owner</span></th><th><span class="th">Listed</span></th><th><span class="th">Uses</span></th><th><span class="th">Reports</span></th><th><span class="th">Updated</span></th><th class="act"><span class="sr">Actions</span></th></tr></thead>
            <tbody>
              {#each templates as t (t.id)}
                <tr>
                  <td><div class="name">{t.name}</div><div class="sub">{typeName[t.type] ?? t.type}</div></td>
                  <td>{t.owner}</td>
                  <td>{t.listing === 'named' ? 'With name' : 'Anonymous'}</td>
                  <td>{t.uses}</td>
                  <td>{#if t.reports.length}<span class="tag">{t.reports.length}</span>{:else}–{/if}</td>
                  <td>{ago(t.updated_at)}</td>
                  <td class="act acts">
                    {#if t.reports.length}<button class="plain" on:click={() => templateAction(t, 'dismiss')}>Dismiss</button>{/if}
                    <button class="plain danger" on:click={() => templateAction(t, 'unlist')}>Unlist</button>
                  </td>
                </tr>
                {#if t.reports.length}
                  <tr class="report"><td colspan="7"><ul>{#each t.reports as r}<li><span class="when">{ago(r.at)}</span>{r.reason}</li>{/each}</ul></td></tr>
                {/if}
              {/each}
            </tbody>
          </table>
        </div>
        {#if !templates.length}<p class="empty">Nothing is listed in the library.</p>{/if}
      {:else if !error}
        <div class="skeleton" aria-hidden="true"><i></i><i></i><i></i></div>
      {/if}
    </div>
  {/if}
</div>

<Modal preventCloseOnClickOutside={false}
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
  .admin { max-width: 1312px; margin: 0 auto; padding: 32px 16px 48px; color: var(--text); }
  h1 { font-size: 28px; font-weight: 600; line-height: 36px; }

  .tabs { display: flex; gap: 4px; margin-top: 16px; border-bottom: 1px solid var(--border); }
  .tabs button { padding: 10px 16px; margin-bottom: -1px; border: 0; border-bottom: 2px solid transparent; background: none; font: inherit; font-size: 14px; color: var(--muted); cursor: pointer; }
  .tabs button:hover { color: var(--text); }
  .tabs button.on { color: var(--text); font-weight: 600; border-bottom-color: var(--blue); }
  .tabs button:focus-visible, .search:focus-visible, th button:focus-visible, .dots:focus-visible, .pop button:focus-visible { outline: 2px solid var(--blue); outline-offset: -2px; }

  .notice { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-top: 16px; padding: 10px 16px; border: 1px solid var(--red); border-radius: 6px; font-size: 14px; background: color-mix(in srgb, var(--red) 10%, var(--card)); }
  .notice button { border: 0; background: none; font-size: 20px; line-height: 1; color: var(--muted); cursor: pointer; }

  .tools { margin: 24px 0 16px; }
  .search { width: 100%; max-width: 360px; height: 40px; padding: 0 12px; border: 1px solid var(--border); border-radius: 6px; background: var(--card); color: var(--text); font: inherit; font-size: 14px; }
  .asof { margin-left: 12px; font-size: 12px; color: var(--muted); white-space: nowrap; }
  .search::placeholder { color: var(--muted); }

  .card { border: 1px solid var(--border); border-radius: 8px; background: var(--card); overflow: hidden; }
  .scroll { overflow-x: auto; }
  table { width: 100%; min-width: 760px; border-collapse: collapse; font-size: 14px; }
  th { padding: 0; text-align: left; border-bottom: 1px solid var(--border); }
  th button { width: 100%; padding: 14px 16px; border: 0; background: none; font: inherit; font-size: 12px; font-weight: 600; color: var(--muted); text-align: left; cursor: pointer; }
  th button:hover { color: var(--text); }
  td { padding: 14px 16px; vertical-align: top; border-top: 1px solid var(--border); color: var(--muted); }
  tbody tr:first-child td { border-top: 0; }
  tbody tr:hover td { background: var(--hover); }
  .name { display: flex; align-items: center; gap: 8px; font-weight: 600; color: var(--text); overflow-wrap: anywhere; }
  .live { display: inline-flex; align-items: center; gap: 6px; }
  .live i { width: 8px; height: 8px; border-radius: 50%; background: var(--green); }
  .sub { margin-top: 2px; font-size: 12px; color: var(--muted); }
  .tag { padding: 1px 8px; border-radius: 4px; font-size: 12px; font-weight: 600; color: var(--red); background: color-mix(in srgb, var(--red) 16%, transparent); }
  .empty { padding: 24px 16px; color: var(--muted); }
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }

  .th { display: block; padding: 14px 16px; font-size: 12px; font-weight: 600; color: var(--muted); }
  .acts { width: auto; white-space: nowrap; }
  .plain { padding: 6px 10px; border: 0; border-radius: 4px; background: none; font: inherit; font-size: 14px; color: var(--text); cursor: pointer; }
  .plain:hover { background: var(--hover); }
  .plain.danger { color: var(--red); }
  tr.report td { padding: 0 16px 14px; border-top: 0; }
  tr.report ul { margin: 0; padding: 10px 12px; list-style: none; border-radius: 6px; background: var(--hover); font-size: 13px; color: var(--text); }
  tr.report li { padding: 3px 0; overflow-wrap: anywhere; }
  tr.report .when { display: inline-block; min-width: 76px; margin-right: 8px; color: var(--muted); }
  .metrics { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 1px; margin-top: 24px; border: 1px solid var(--border); border-radius: 8px; background: var(--border); overflow: hidden; }
  .metric { display: flex; flex-direction: column; gap: 6px; padding: 20px 24px; background: var(--card); }
  .metric .label { font-size: 14px; font-weight: 600; color: var(--muted); }
  .metric strong { font-size: 36px; font-weight: 600; line-height: 44px; }
  .metric .foot { min-height: 24px; font-size: 12px; color: var(--muted); }
  .act { width: 56px; padding: 6px 8px; text-align: right; }
  .menu { position: relative; display: inline-block; }
  .dots { width: 36px; height: 36px; border: 0; border-radius: 6px; background: none; font-size: 20px; line-height: 1; color: var(--muted); cursor: pointer; }
  .dots:hover, .dots[aria-expanded='true'] { background: var(--hover); color: var(--text); }
  .pop { position: absolute; z-index: 10; top: 100%; right: 0; min-width: 140px; padding: 4px; border: 1px solid var(--border); border-radius: 6px; background: var(--card); box-shadow: 0 4px 16px rgba(0, 0, 0, 0.12); text-align: left; }
  .pop button { display: block; width: 100%; padding: 8px 12px; border: 0; border-radius: 4px; background: none; font: inherit; font-size: 14px; color: var(--text); text-align: left; cursor: pointer; }
  .pop button:hover { background: var(--hover); }
  .pop .danger { color: var(--red); }

  .skeleton { display: flex; flex-direction: column; gap: 12px; padding: 24px; }
  .skeleton i { display: block; height: 14px; border-radius: 3px; background: var(--border); animation: pulse 1.4s ease-in-out infinite; }
  .skeleton i:nth-child(2) { width: 70%; }
  .skeleton i:nth-child(3) { width: 45%; }
  @keyframes pulse { 50% { opacity: 0.55; } }
  @media (prefers-reduced-motion: reduce) { .skeleton i { animation: none; } }
  .modal-note { margin-top: 16px; color: var(--cds-text-secondary); }
</style>
