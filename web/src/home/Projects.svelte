<script lang="ts">
  import {
    DataTable, DataTableSkeleton, Search, Button, OverflowMenu, OverflowMenuItem, Modal, TextInput, InlineNotification,
    ContentSwitcher, Switch,
  } from 'carbon-components-svelte';
  import Add from 'carbon-icons-svelte/lib/Add.svelte';
  import Welcome from './Welcome.svelte';
  import ShareDialog from '../project/ShareDialog.svelte';
  import { api, json, type Project, type ProjectType } from '../lib/api';
  import { downloadZip } from '../lib/download';

  export let user: { id: string; name: string };
  $: name = user.name;
  export let welcome: boolean;
  let introDone = !welcome;

  let projects: Project[] | undefined;
  let error = '';
  api<Project[]>('/projects').then((p) => (projects = p)).catch((e) => (error = String(e)));

  function ago(iso: string) {
    const min = (Date.now() - Date.parse(iso)) / 60000;
    const n = (x: number, unit: string) => `${x} ${unit}${x === 1 ? '' : 's'} ago`;
    if (min < 1) return 'Just now';
    if (min < 60) return n(Math.floor(min), 'minute');
    if (min < 60 * 24) return n(Math.floor(min / 60), 'hour');
    const days = Math.floor(min / 60 / 24);
    if (days === 1) return 'Yesterday';
    if (days < 7) return n(days, 'day');
    if (days < 30) return n(Math.floor(days / 7), 'week');
    if (days < 365) return n(Math.floor(days / 30), 'month');
    return n(Math.floor(days / 365), 'year');
  }
  const types: { type: ProjectType; label: string }[] = [
    { type: 'latex', label: 'LaTeX' },
    { type: 'typst', label: 'Typst' },
    { type: 'markdown', label: 'Markdown' },
  ];
  const typeLabel = (t: ProjectType) => types.find((x) => x.type === t)!.label;

  const headers = [
    { key: 'name', value: 'Name', width: '50%', sort: (a: unknown, b: unknown) => String(a).localeCompare(String(b), 'en', { sensitivity: 'base' }) },
    { key: 'owner', value: 'Owner', width: '22%', sort: false },
    { key: 'updatedAt', value: 'Last edited', width: '20%' },
    { key: 'actions', empty: true, width: '8%', sort: false },
  ] as const;
  let sortKey: 'name' | 'updatedAt' | null = 'updatedAt';
  let sortDirection: 'ascending' | 'descending' | 'none' = 'descending';
  let query = '';
  $: q = query.trim().toLowerCase();
  $: rows = (projects ?? [])
    .map((p) => ({ ...p, owner: p.role === 'owner' ? 'You' : (p.owner ?? '') }))
    .filter((p) => !q || `${p.name} ${p.owner}`.toLowerCase().includes(q));
  const byId = (id: string) => projects!.find((p) => p.id === id)!;
  const others = (p: Project) => Math.max(0, (p.members ?? 1) - 1);

  let action: { kind: 'create' | 'rename' | 'delete' | 'leave'; project?: Project } | undefined;

  let sharing: Project | undefined;
  let shareOpen = false;
  $: if (!shareOpen) sharing = undefined;
  const gone = (id: string) => (projects = projects?.filter((p) => p.id !== id));
  let draft = '';
  let typeIndex = 0;
  let busy = false;
  $: valid = draft.trim().length >= 1 && draft.trim().length <= 100;

  function start(kind: 'create' | 'rename' | 'delete' | 'leave', project?: Project) {
    action = { kind, project };
    draft = kind === 'rename' ? project!.name : '';
    error = '';
  }
  function focusInput(node: HTMLElement) {
    requestAnimationFrame(() => {
      const input = node.querySelector('input')!;
      input.focus();
      input.select();
    });
  }
  function onKey(e: KeyboardEvent) {
    if (e.key === 'Enter') { e.preventDefault(); submit(); }
    if (e.key === 'Escape') action = undefined;
  }
  function onLeave(e: FocusEvent) {
    if (!action || busy || (e.currentTarget as HTMLElement).contains(e.relatedTarget as Node | null)) return;
    if (action.kind === 'rename') submit();
    else if (action.kind === 'create' && !draft.trim()) action = undefined;
  }

  async function submit() {
    if (!action || busy || (action.kind !== 'delete' && action.kind !== 'leave' && !valid)) return;
    if (action.kind === 'rename' && draft.trim() === action.project!.name) return void (action = undefined);
    busy = true;
    try {
      const { kind, project } = action;
      if (kind === 'create') {
        const p = await api<Project>('/projects', json('POST', { name: draft.trim(), type: types[typeIndex].type }));
        projects = [p, ...(projects ?? [])];
      } else if (kind === 'rename') {
        const p = await api<Project>(`/projects/${project!.id}`, json('PATCH', { name: draft.trim() }));
        projects = projects!.map((x) => (x.id === p.id ? { ...x, name: p.name, updatedAt: p.updatedAt } : x));
      } else if (kind === 'leave') {
        await api(`/projects/${project!.id}/members/${user.id}`, { method: 'DELETE' });
        gone(project!.id);
      } else {
        await api(`/projects/${project!.id}`, { method: 'DELETE' });
        gone(project!.id);
      }
      action = undefined;
    } catch (e) {
      error = String(e);
    } finally {
      busy = false;
    }
  }
</script>

<main class="home">
  <div>
    <Welcome {name} animate={welcome} ondone={() => (introDone = true)} />
    <p class="motto follow" class:waiting={!introDone} class:enter={welcome}>Writing reports can be fun.</p>
  </div>

  <section class="follow" class:waiting={!introDone} class:enter={welcome}>
    {#if error && action?.kind !== 'delete' && action?.kind !== 'leave'}
      <InlineNotification kind="error" lowContrast title="Something went wrong" subtitle={error} on:close={() => (error = '')} />
    {/if}

    <div class="toolbar">
      <div class="search"><Search size="lg" placeholder="Search projects" labelText="Search projects" bind:value={query} /></div>
      <Button class="btn-main" icon={Add} on:click={() => start('create')} disabled={action?.kind === 'create'}>New project</Button>
    </div>

    <div class="block">
      {#if action?.kind === 'create'}
        <div class="draft" role="group" use:focusInput on:keydown={onKey} on:focusout={onLeave}>
          <TextInput hideLabel labelText="Project name" placeholder="Name your project" bind:value={draft} maxlength={100} disabled={busy} />
          <div class="types">
            <ContentSwitcher size="sm" bind:selectedIndex={typeIndex}>
              {#each types as t}<Switch text={t.label} disabled={busy} />{/each}
            </ContentSwitcher>
          </div>
          <div class="draft-actions">
            <Button kind="ghost" size="field" on:click={() => (action = undefined)} disabled={busy}>Cancel</Button>
            <Button size="field" icon={Add} on:click={submit} disabled={!valid || busy}>{busy ? 'Creating…' : 'Create project'}</Button>
          </div>
        </div>
      {/if}

      {#if !projects}
        {#if !error}<DataTableSkeleton showHeader={false} showToolbar={false} columns={4} rows={4} />{/if}
      {:else if projects.length === 0}
        {#if action?.kind !== 'create'}
          <div class="empty">
            <h2>No projects yet</h2>
            <p>Create your first project with New project, or ask someone to share one with you.</p>
          </div>
        {/if}
      {:else}
        <DataTable sortable {headers} {rows} bind:sortKey bind:sortDirection>
          <svelte:fragment slot="cell" let:row let:cell>
            {#if cell.key === 'name'}
              {#if action?.kind === 'rename' && action.project?.id === row.id}
                <div class="rename" role="group" use:focusInput on:keydown={onKey} on:focusout={onLeave}>
                  <TextInput hideLabel size="sm" labelText="Project name" bind:value={draft} maxlength={100} disabled={busy} />
                </div>
              {:else}
                <a class="name" href="/p/{row.id}">{row.name}</a>
              {/if}
              <div class="type">{typeLabel(row.type)}</div>
            {:else if cell.key === 'owner'}
              <span class="owner">
                {cell.value}
                {#if others(byId(row.id))}
                  {@const n = others(byId(row.id))}
                  <span class="more" title="{n} collaborator{n === 1 ? '' : 's'}" aria-label="{n} collaborator{n === 1 ? '' : 's'}">+{n}</span>
                {/if}
              </span>
            {:else if cell.key === 'updatedAt'}
              <span class="edited">{ago(cell.value)}</span>
            {:else if cell.key === 'actions'}
              <OverflowMenu flipped iconDescription="Project actions">
                {#if row.role !== 'viewer'}<OverflowMenuItem text="Rename" on:click={() => start('rename', byId(row.id))} />{/if}
                <OverflowMenuItem text="Share" on:click={() => { sharing = byId(row.id); shareOpen = true; }} />
                <OverflowMenuItem text="Download project (.zip)" on:click={() => downloadZip(row.id, row.name).catch((e) => (error = String(e)))} />
                {#if row.role === 'owner'}
                  <OverflowMenuItem danger text="Delete" on:click={() => start('delete', byId(row.id))} />
                {:else}
                  <OverflowMenuItem danger text="Leave" on:click={() => start('leave', byId(row.id))} />
                {/if}
              </OverflowMenu>
            {/if}
          </svelte:fragment>
        </DataTable>
        {#if !rows.length}<p class="none">No project matches "{query}".</p>{/if}
      {/if}
    </div>
  </section>
</main>

{#if sharing}
  <ShareDialog bind:open={shareOpen} projectId={sharing.id} projectName={sharing.name} me={user} role={sharing.role}
    onleft={() => { if (sharing) gone(sharing.id); shareOpen = false; }} />
{/if}

{#if action?.kind === 'delete' || action?.kind === 'leave'}
  {@const leaving = action.kind === 'leave'}
  <Modal
    open
    size="xs"
    danger
    modalHeading={leaving ? `Leave "${action.project?.name}"?` : `Delete "${action.project?.name}"?`}
    primaryButtonText={leaving ? 'Leave' : 'Delete'}
    secondaryButtonText="Cancel"
    primaryButtonDisabled={busy}
    selectorPrimaryFocus=".bx--btn--secondary"
    on:submit={submit}
    on:click:button--secondary={() => (action = undefined)}
    on:close={() => (action = undefined)}
  >
    <p>{leaving ? "You'll lose access until someone shares it with you again." : 'The project and everything in it will be gone for good.'}</p>
    {#if error}<InlineNotification kind="error" lowContrast hideCloseButton title="Didn't work" subtitle={error} />{/if}
  </Modal>
{/if}

<style>
  .home { max-width: 1056px; margin: 0 auto; padding: 32px 16px 48px; display: flex; flex-direction: column; gap: 24px; }
  .motto { margin-top: 4px; color: var(--cds-text-secondary); }

  .follow.waiting { visibility: hidden; }
  .follow.enter:not(.waiting) { animation: follow .5s cubic-bezier(.2, .8, .2, 1) backwards; }
  section.follow.enter:not(.waiting) { animation-delay: .1s; }
  @keyframes follow { from { opacity: 0; transform: translateY(12px); } }

  .toolbar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 16px; margin-bottom: 24px; }
  .search { flex: 0 1 33.333%; min-width: 240px; }
  .search :global(.bx--search-input) { background: var(--cds-layer-01); }

  .block { background: var(--cds-background); box-shadow: var(--surface-shadow); }
  .block :global(.bx--data-table-container) { padding: 0; background: none; min-width: 560px; }
  .block :global(.bx--data-table), .block :global(.bx--data-table thead), .block :global(.bx--data-table tbody) { background: none; }
  .block :global(.bx--table-sort) { justify-content: flex-start; gap: 8px; }
  .block :global(.bx--table-sort__icon), .block :global(.bx--table-sort__icon-unsorted) { fill: var(--cds-text-helper); margin-left: 0; }
  .block :global(.bx--data-table thead tr th) {
    background: none; height: 48px; font-weight: 600; color: var(--cds-text-primary);
    border-bottom: 1px solid var(--cds-border-subtle-01);
  }
  .block :global(.bx--data-table thead .bx--table-sort) { background: none; height: 48px; font-weight: 600; }
  .block :global(.bx--data-table thead .bx--table-sort:hover) { background: var(--cds-layer-hover-01); }
  .block :global(.bx--data-table thead .bx--table-header-label) { font-weight: 600; }
  .block :global(.bx--data-table tbody tr) { background: none; }
  .block :global(.bx--data-table tbody tr td) {
    background: none; padding: 16px; vertical-align: top; border-top: 1px solid var(--cds-border-subtle-01); border-bottom: 0;
    color: var(--cds-text-secondary);
  }
  .block :global(.bx--data-table tbody tr:hover td) { background: var(--cds-layer-01); }
  .block :global(.bx--data-table tbody tr td:last-child) { padding: 0; text-align: right; }
  .block :global(.bx--overflow-menu) { width: 48px; height: 48px; }

  .name { font-weight: 600; color: var(--cds-text-primary); text-decoration: none; overflow-wrap: anywhere; }
  .name:hover { text-decoration: underline; }
  .type { margin-top: 4px; font-size: 12px; color: var(--cds-text-helper); }
  .owner { display: inline-flex; align-items: center; gap: 8px; }
  .more { font-size: 12px; color: var(--cds-text-helper); }
  .rename { max-width: 400px; }
  .none { padding: 16px; color: var(--cds-text-secondary); }

  .draft { display: flex; flex-wrap: wrap; align-items: center; gap: 16px; padding: 16px; border-bottom: 1px solid var(--cds-border-subtle-01); }
  .draft :global(.bx--form-item) { flex: 1; min-width: 200px; max-width: 480px; }
  .draft-actions { display: flex; gap: 8px; margin-left: auto; }
  .types { width: 312px; }

  .empty { padding: 64px 16px; text-align: center; }
  .empty h2 { font-size: 20px; line-height: 28px; font-weight: 400; }
  .empty p { max-width: 400px; margin: 8px auto 0; color: var(--cds-text-secondary); }

  @media (prefers-reduced-motion: reduce) { .follow.enter:not(.waiting) { animation: none; } }
</style>
