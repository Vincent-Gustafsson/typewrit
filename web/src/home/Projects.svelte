<script lang="ts">
  import { onMount } from 'svelte';
  import {
    Search, Button, OverflowMenu, OverflowMenuItem, Modal, TextInput, InlineNotification,
    Dropdown,
  } from 'carbon-components-svelte';
  import Add from 'carbon-icons-svelte/lib/Add.svelte';
  import Upload from 'carbon-icons-svelte/lib/Upload.svelte';
  import Grid from 'carbon-icons-svelte/lib/Grid.svelte';
  import List from 'carbon-icons-svelte/lib/List.svelte';
  import ArrowUp from 'carbon-icons-svelte/lib/ArrowUp.svelte';
  import ArrowDown from 'carbon-icons-svelte/lib/ArrowDown.svelte';
  import UserMultiple from 'carbon-icons-svelte/lib/UserMultiple.svelte';
  import Thumb from './Thumb.svelte';
  import TemplateLibrary from './TemplateLibrary.svelte';
  import Catalog from 'carbon-icons-svelte/lib/Catalog.svelte';
  import TypeIcon from '../lib/TypeIcon.svelte';
  import Welcome from './Welcome.svelte';
  import { openProject } from '../lib/session';
  import ShareDialog from '../project/ShareDialog.svelte';
  import { api, json, type Project, type ProjectType } from '../lib/api';
  import { downloadZip } from '../lib/download';
  import { dropEntries, walk, pack } from '../lib/folder';
  import Footer from '../Footer.svelte';

  export let user: { id: string; name: string };
  $: name = user.name;
  export let welcome: boolean;
  let introDone = !welcome;
  let settled = false;
  $: if (projects && !settled) setTimeout(() => (settled = true), 1200);

  let projects: Project[] | undefined;
  let error = '';
  api<Project[]>('/projects').then((p) => (projects = p)).catch((e) => (error = String(e)));

  // Thumbnails and excerpts are made a few seconds after the last edit, often just after this list was fetched
  // (leaving a project sends one on the way out): look again shortly, and when the tab comes back into view.
  async function refreshPictures() {
    const fresh = await api<Project[]>('/projects').catch(() => undefined);
    if (!fresh || !projects) return;
    const byId = new Map(fresh.map((p) => [p.id, p]));
    projects = projects.map((p) => {
      const f = byId.get(p.id);
      return f ? { ...p, thumbAt: f.thumbAt, excerpt: f.excerpt } : p;
    });
  }
  onMount(() => {
    const timers = [setTimeout(refreshPictures, 4000), setTimeout(refreshPictures, 15_000)];
    const visible = () => document.visibilityState === 'visible' && refreshPictures();
    document.addEventListener('visibilitychange', visible);
    return () => {
      timers.forEach(clearTimeout);
      document.removeEventListener('visibilitychange', visible);
    };
  });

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
  const types: { type: ProjectType; label: string; hint: string }[] = [
    { type: 'latex', label: 'LaTeX', hint: 'The classic. Compiled on our server into a PDF.' },
    { type: 'typst', label: 'Typst', hint: 'LaTeX quality with a source you can read. Compiled in your browser into a PDF.' },
    { type: 'markdown', label: 'Markdown', hint: 'Notes and quick write-ups. The preview is a web page, no PDF.' },
  ];
  const typeLabel = (t: ProjectType) => types.find((x) => x.type === t)!.label;

  let sortDirection: 'ascending' | 'descending' = 'descending'; // newest first
  let query = '';
  $: q = query.trim().toLowerCase();

  // Thumbnails or a list, remembered
  let view: 'grid' | 'list' = localStorage.getItem('typewrit-home-view') === 'list' ? 'list' : 'grid';
  const setView = (v: 'grid' | 'list') => { view = v; localStorage.setItem('typewrit-home-view', v); };
  const owners = [{ id: 'any', text: 'Owned by anyone' }, { id: 'me', text: 'Owned by me' }, { id: 'others', text: 'Owned by others' }];
  let ownerFilter = 'any';

  $: rows = (projects ?? [])
    .map((p) => ({ ...p, owner: p.role === 'owner' ? 'You' : (p.owner ?? '') }))
    .filter((p) => ownerFilter === 'any' || (ownerFilter === 'me') === (p.role === 'owner'))
    .filter((p) => !q || `${p.name} ${p.owner}`.toLowerCase().includes(q));
  $: cards = [...rows].sort((a, b) => (Date.parse(a.updatedAt) - Date.parse(b.updatedAt)) * (sortDirection === 'ascending' ? 1 : -1));
  const byId = (id: string) => projects!.find((p) => p.id === id)!;
  function open(e: MouseEvent, row: { id: string; name: string }) {
    if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    openProject(row.id, row.name);
  }
  const others = (p: Project) => Math.max(0, (p.members ?? 1) - 1);

  let libraryOpen = false;
  let action: { kind: 'create' | 'rename' | 'delete' | 'leave'; project?: Project } | undefined;

  let sharing: Project | undefined;
  let shareOpen = false;
  $: if (!shareOpen) sharing = undefined;
  const gone = (id: string) => (projects = projects?.filter((p) => p.id !== id));
  let draft = '';
  let typeId: ProjectType = 'latex';
  let busy = false;
  $: valid = draft.trim().length >= 1 && draft.trim().length <= 100;

  function start(kind: 'create' | 'rename' | 'delete' | 'leave', project?: Project) {
    action = { kind, project };
    draft = kind === 'rename' ? project!.name : '';
    if (kind === 'create') typeId = 'latex';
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
  }

  // New project from a zip (an Overleaf export, a zipped folder): the server unpacks it
  type Imported = Project & { files: number; skipped: { path: string; reason: string }[] };
  let zipPicker: HTMLInputElement;
  let note = '';
  async function importZip(file: File, name = '') {
    if (busy) return;
    if (!/\.zip$/i.test(file.name)) return void (error = 'Only .zip files can be imported.');
    busy = true;
    error = '';
    note = '';
    try {
      const title = (name.trim() || file.name.replace(/\.zip$/i, '')).slice(0, 100);
      const p = await api<Imported>(`/projects/import?name=${encodeURIComponent(title)}`, { method: 'POST', body: file });
      api('/events', json('POST', { events: [{ name: 'project.imported', props: { type: p.type } }] })).catch(() => {});
      action = undefined;
      if (p.skipped.length) {
        // Stay here, so the person reads what was left out; the project is in the list
        projects = [p, ...(projects ?? [])];
        note = `Imported "${p.name}", but ${p.skipped.length} file${p.skipped.length === 1 ? ' was' : 's were'} left out: ${p.skipped.slice(0, 3).map((s) => `${s.path} (${s.reason})`).join(', ')}${p.skipped.length > 3 ? ', …' : ''}.`;
      } else openProject(p.id, p.name);
    } catch (e) {
      error = String(e);
    } finally {
      busy = false;
    }
  }
  function pickedZip() {
    const file = zipPicker.files?.[0];
    zipPicker.value = '';
    if (file) importZip(file, draft);
  }
  // Drop a zip anywhere on the page
  let dragging = false;
  const hasFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files');
  const idle = () => !action && !libraryOpen && !sharing && !busy;
  function onDragOver(e: DragEvent) {
    if (!hasFiles(e)) return;
    e.preventDefault(); // otherwise the browser opens the file
    dragging = idle();
  }
  function onDrop(e: DragEvent) {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragging = false;
    if (!idle()) return;
    const entries = dropEntries(e.dataTransfer); // before any await: the browser empties the drop afterwards
    const dir = entries.find((en) => en.isDirectory);
    if (dir) return void importFolder(entries, dir.name);
    const file = e.dataTransfer?.files[0];
    if (file) importZip(file);
  }
  // A folder is packed into a zip here and sent like any other zip
  async function importFolder(entries: FileSystemEntry[], name: string) {
    error = '';
    note = '';
    busy = true;
    try {
      const items = await walk(entries);
      if (!items.length) throw new Error('That folder has no files to import.');
      busy = false;
      await importZip(new File([await pack(items)], `${name}.zip`));
    } catch (e) {
      error = (e as Error).message;
    } finally {
      busy = false;
    }
  }

  async function submit() {
    if (!action || busy || (action.kind !== 'delete' && action.kind !== 'leave' && !valid)) return;
    if (action.kind === 'rename' && draft.trim() === action.project!.name) return void (action = undefined);
    busy = true;
    try {
      const { kind, project } = action;
      if (kind === 'create') {
        const p = await api<Project>('/projects', json('POST', { name: draft.trim(), type: typeId }));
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

{#snippet menu(row: Project)}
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
{/snippet}

<svelte:window on:dragover={onDragOver} on:dragleave={(e) => !e.relatedTarget && (dragging = false)} on:drop={onDrop} />
<input bind:this={zipPicker} type="file" accept=".zip,application/zip" hidden on:change={pickedZip} />

{#if dragging}
  <div class="dropzone" aria-hidden="true"><p>Drop a .zip or a folder to import it as a new project</p></div>
{/if}

<main class="home">
  <div class="greeting" class:drop={!welcome}>
    <Welcome {name} animate={welcome} ondone={() => (introDone = true)} />
  </div>

  <section class="follow" class:waiting={!introDone} class:enter={welcome}>
    {#if error && action?.kind !== 'create' && action?.kind !== 'delete' && action?.kind !== 'leave'}
      <div class="notice"><InlineNotification kind="error" lowContrast title="Something went wrong" subtitle={error} on:close={() => (error = '')} /></div>
    {/if}

    {#if note}
      <div class="notice"><InlineNotification kind="warning" lowContrast title="Imported" subtitle={note} on:close={() => (note = '')} /></div>
    {/if}

    {#if !projects && !error}<div class="reserve"></div>{/if}

    {#if projects?.length}
      <div class="toolbar" class:drop={!welcome}>
        <div class="search"><Search size="xl" placeholder="Search projects" labelText="Search projects" bind:value={query} /></div>
        <div class="buttons">
          <Button class="btn-outline" icon={Catalog} on:click={() => (libraryOpen = true)}>Templates</Button>
          <Button class="btn-blue" icon={Add} on:click={() => start('create')}>New project</Button>
        </div>
      </div>
    {/if}

    {#if projects?.length}
      <div class="listhead" class:drop={!welcome}>
        <h2>Projects</h2>
        <div class="pick"><Dropdown type="inline" size="sm" hideLabel labelText="Owner" items={owners} bind:selectedId={ownerFilter} /></div>
        <button class="edited-head" on:click={() => (sortDirection = sortDirection === 'ascending' ? 'descending' : 'ascending')}
          title={sortDirection === 'descending' ? 'Newest first' : 'Oldest first'}>
          Last edited <svelte:component this={sortDirection === 'descending' ? ArrowDown : ArrowUp} size={16} />
        </button>
        <div class="tools">
          <Button kind="ghost" size="field" iconDescription={view === 'grid' ? 'List view' : 'Thumbnail view'} tooltipPosition="bottom" tooltipAlignment="end"
            icon={view === 'grid' ? List : Grid} on:click={() => setView(view === 'grid' ? 'list' : 'grid')} />
        </div>
      </div>
    {/if}

    <div class="block" class:grid={view === 'grid'} class:fresh={!settled}>
      {#if !projects}
        {#if !error}
          {#if view === 'grid'}
            <ul class="cards skeleton" aria-hidden="true">
              {#each [0, 1, 2, 3, 4, 5, 6, 7] as i}
                <li class="card"><div class="preview"><span class="paper"></span></div><div class="meta"><i class="sq"></i><div class="info"><i class="bar"></i><i class="bar short"></i></div></div></li>
              {/each}
            </ul>
          {:else}
            <div class="list skeleton" aria-hidden="true">
              {#each [0, 1, 2, 3, 4] as i}
                <div class="item"><i class="sq"></i><i class="bar"></i><i class="bar short"></i><i class="bar short"></i></div>
              {/each}
            </div>
          {/if}
        {/if}
      {:else if projects.length === 0}
        <div class="empty">
          <div class="stack" aria-hidden="true"><i></i><i></i><i><b></b><b></b><b></b><b></b></i></div>
          <h2>No projects yet</h2>
          <p>Create your first project and we'll start you off with a sample report. Or ask someone to share one with you.</p>
          <div class="buttons center">
            <Button class="btn-blue" icon={Add} on:click={() => start('create')}>Create your first project</Button>
            <Button class="btn-outline" icon={Catalog} on:click={() => (libraryOpen = true)}>Browse templates</Button>
          </div>
        </div>
      {:else}
        {#if view === 'grid'}
          <ul class="cards">
            {#each cards as row, i (row.id)}
              <li class="card" style:--i={Math.min(i, 12)}>
                <a class="preview" href="/p/{row.id}" on:click={(e) => open(e, row)} tabindex="-1" aria-hidden="true"><Thumb id={row.id} thumbAt={row.thumbAt} excerpt={row.excerpt} /></a>
                <div class="meta">
                  <TypeIcon type={row.type} />
                  <div class="info">
                    {#if action?.kind === 'rename' && action.project?.id === row.id}
                      <div class="rename" role="group" use:focusInput on:keydown={onKey} on:focusout={onLeave}>
                        <TextInput hideLabel size="sm" labelText="Project name" bind:value={draft} maxlength={100} disabled={busy} />
                      </div>
                    {:else}
                      <a class="name" href="/p/{row.id}" on:click={(e) => open(e, row)}>{row.name}</a>
                    {/if}
                    <div class="when" title="{row.role === 'owner' ? '' : `${row.owner} · `}{ago(row.updatedAt)}">
                      {#if others(byId(row.id))}
                        {@const n = others(byId(row.id))}
                        <span class="people" title="{n} collaborator{n === 1 ? '' : 's'}"><UserMultiple size={16} /></span>
                      {/if}
                      <span class="when-text">{row.role === 'owner' ? '' : `${row.owner} · `}{ago(row.updatedAt)}</span>
                    </div>
                  </div>
                  {@render menu(row)}
                </div>
              </li>
            {/each}
          </ul>
        {:else}
          <div class="list">
            {#each cards as row, i (row.id)}
              <div class="item" style:--i={Math.min(i, 12)}>
                <TypeIcon type={row.type} />
                <div class="title">
                  {#if action?.kind === 'rename' && action.project?.id === row.id}
                    <div class="rename" role="group" use:focusInput on:keydown={onKey} on:focusout={onLeave}>
                      <TextInput hideLabel size="sm" labelText="Project name" bind:value={draft} maxlength={100} disabled={busy} />
                    </div>
                  {:else}
                    <a class="name" href="/p/{row.id}" on:click={(e) => open(e, row)}>{row.name}</a>
                  {/if}
                  {#if others(byId(row.id))}
                    {@const n = others(byId(row.id))}
                    <span class="people" title="{n} collaborator{n === 1 ? '' : 's'}"><UserMultiple size={20} /></span>
                  {/if}
                </div>
                <span class="owner">{row.owner || '–'}</span>
                <span class="edited">{ago(row.updatedAt)}</span>
                {@render menu(row)}
              </div>
            {/each}
          </div>
        {/if}
        {#if !rows.length}<p class="none">{q ? `No project matches "${query}".` : 'No projects match this filter.'}</p>{/if}
      {/if}
    </div>
  </section>
</main>

<Footer />

{#if libraryOpen}<TemplateLibrary onclose={() => (libraryOpen = false)} />{/if}

{#if sharing}
  <ShareDialog bind:open={shareOpen} projectId={sharing.id} projectName={sharing.name} me={user} role={sharing.role}
    onleft={() => { if (sharing) gone(sharing.id); shareOpen = false; }} />
{/if}

{#if action?.kind === 'create'}
  <Modal preventCloseOnClickOutside={false}
    open
    size="sm"
    class="modal-blue"
    modalHeading="New project"
    primaryButtonText={busy ? 'Creating…' : 'Create project'}
    secondaryButtonText="Cancel"
    primaryButtonDisabled={!valid || busy}
    selectorPrimaryFocus="#new-project-name"
    on:submit={submit}
    on:click:button--secondary={() => (action = undefined)}
    on:close={() => (action = undefined)}
  >
    <TextInput id="new-project-name" labelText="Name" placeholder="Name your project" bind:value={draft} maxlength={100} disabled={busy}
      on:keydown={(e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } }} />
    <div class="format">
      <div class="type-pick">
        <Dropdown labelText="Type" items={types.map((t) => ({ id: t.type, text: t.label }))} bind:selectedId={typeId} let:item>
          <span class="option"><TypeIcon type={item.id as ProjectType} size={20} />{item.text}</span>
        </Dropdown>
        <span class="current" aria-hidden="true"><TypeIcon type={typeId as ProjectType} size={20} /></span>
      </div>
      <p class="hint">{types.find((t) => t.type === typeId)?.hint}</p>
    </div>
    <div class="zip">
      <Button kind="ghost" size="small" icon={Upload} disabled={busy} on:click={() => zipPicker.click()}>Import a .zip instead</Button>
      <span class="hint">Coming from Overleaf? Download your project as source and drop the .zip here.</span>
    </div>
    {#if error}<InlineNotification kind="error" lowContrast hideCloseButton title="Didn't work" subtitle={error} />{/if}
  </Modal>
{/if}

{#if action?.kind === 'delete' || action?.kind === 'leave'}
  {@const leaving = action.kind === 'leave'}
  <Modal preventCloseOnClickOutside={false}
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
  .zip { display: flex; align-items: center; gap: 8px; margin-top: 12px; flex-wrap: wrap; }
  .zip .hint { font-size: 14px; color: var(--cds-text-secondary); }
  .dropzone {
    position: fixed; inset: 0; z-index: 9000; display: grid; place-items: center; pointer-events: none;
    background: color-mix(in srgb, var(--cds-background) 88%, transparent);
    border: 3px dashed var(--cds-focus); outline-offset: -12px;
  }
  .dropzone p { font-size: 20px; font-weight: 600; color: var(--cds-text-primary); }
  .home { min-height: calc(100vh - 48px); max-width: 1056px; margin: 0 auto; padding: 32px 16px 48px; display: flex; flex-direction: column; gap: 24px; }

  .buttons { display: flex; flex-wrap: wrap; gap: 8px; }
  .buttons.center { justify-content: center; }
  .follow.waiting { visibility: hidden; }
  .follow.enter:not(.waiting) { animation: follow .5s cubic-bezier(.2, .8, .2, 1) backwards; }
  section.follow.enter:not(.waiting) { animation-delay: .1s; }
  @keyframes follow { from { opacity: 0; transform: translateY(-12px); } }
  .drop { animation: drop .5s cubic-bezier(.2, .8, .2, 1) backwards; }
  .toolbar.drop { animation-delay: .06s; }
  .listhead.drop { animation-delay: .12s; }
  @keyframes drop { from { opacity: 0; transform: translateY(-14px); } }

  .notice { display: flex; justify-content: center; }
  .notice :global(.bx--inline-notification) { margin: 0 0 24px; }
  .toolbar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 16px; margin-bottom: 24px; }
  .search { flex: 0 1 280px; min-width: 200px; }
  .search :global(.bx--search-input) { background: var(--cds-layer-01); }

  .listhead, .item { --cols: 40px minmax(0, 1fr) 168px 150px 96px; display: grid; grid-template-columns: var(--cols); align-items: center; gap: 0 12px; padding-left: 12px; }
  .listhead { min-height: 56px; margin-bottom: 8px; }
  .listhead h2 { grid-column: 1 / 3; font-size: 16px; font-weight: 600; line-height: 24px; }
  .pick :global(.bx--dropdown) { background: none; }
  .edited-head { display: inline-flex; align-items: center; gap: 4px; padding: 0; border: 0; background: none; font: inherit; font-size: 14px; font-weight: 600; color: var(--cds-text-primary); cursor: pointer; }
  .edited-head:hover { text-decoration: underline; }
  .pick :global(.bx--list-box__field) { padding-left: 0; }
  .pick :global(.bx--list-box__label) { font-size: 14px; font-weight: 600; color: var(--cds-text-primary); }
  .tools { display: flex; justify-content: flex-end; }
  .tools :global(.bx--btn--ghost) { color: var(--cds-icon-secondary); }

  .block { background: var(--cds-background); box-shadow: var(--surface-shadow); }
  .block.grid { background: none; box-shadow: none; }

  .cards { list-style: none; display: grid; grid-template-columns: repeat(auto-fill, minmax(188px, 1fr)); gap: 24px 20px; }
  .card { display: flex; flex-direction: column; background: var(--cds-background); box-shadow: var(--surface-shadow); transition: box-shadow .15s; }
  .card:hover, .card:focus-within { box-shadow: 0 0 0 2px var(--card-ring), var(--surface-shadow); }
  .preview { display: block; border-bottom: 1px solid var(--cds-border-subtle-01); background: #fff; }
  .meta { display: flex; align-items: flex-start; gap: 10px; padding: 12px 0 12px 12px; }
  .meta :global(.type-icon) { margin-top: 2px; }
  .info { flex: 1; min-width: 0; }
  .info .name { display: block; line-height: 20px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 14px; }
  .when { display: flex; align-items: center; gap: 4px; margin-top: 2px; font-size: 12px; color: var(--cds-text-helper); }
  .when-text { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .people { flex: none; }
  .people { display: inline-flex; color: var(--cds-icon-secondary); }
  .meta :global(.bx--overflow-menu) { width: 32px; height: 40px; flex: none; }
  .block:not(.grid) { box-shadow: none; background: none; }
  .list { border-top: 1px solid var(--cds-border-subtle-01); }
  .item { border-bottom: 1px solid var(--cds-border-subtle-01); }
  .item { min-height: 56px; }
  .item:hover { background: var(--cds-layer-hover-01); }
  .item .title { display: flex; align-items: center; gap: 10px; min-width: 0; }
  .item .name { line-height: 20px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; }
  .item .owner, .item .edited { font-size: 14px; color: var(--cds-text-secondary); }
  .item :global(.bx--overflow-menu) { width: 48px; height: 48px; justify-self: end; }
  .name { font-weight: 600; color: var(--cds-text-primary); text-decoration: none; overflow-wrap: anywhere; }
  .name:hover { text-decoration: underline; }
  .rename { max-width: 400px; }
  .none { padding: 16px; color: var(--cds-text-secondary); }


  .fresh .card, .fresh .item { animation: rise .4s cubic-bezier(.2, .8, .2, 1) backwards; animation-delay: calc(150ms + var(--i) * 35ms); }
  @keyframes rise { from { opacity: 0; transform: translateY(10px); } }

  .skeleton { animation: skel-in .3s .25s backwards; }
  @keyframes skel-in { from { opacity: 0; } }
  .skeleton .card:hover { box-shadow: var(--surface-shadow); }
  .skeleton .paper { display: block; height: 242px; background: var(--cds-layer-01); }
  .skeleton .sq { width: 20px; height: 20px; background: var(--cds-layer-accent-01); }
  .skeleton .bar { display: block; height: 10px; background: var(--cds-layer-accent-01); }
  .reserve { height: 136px; }
  .skeleton .info { display: flex; flex-direction: column; gap: 8px; padding: 4px 12px 0 0; }
  .skeleton .short { width: 55%; }
  .skeleton .item { grid-template-columns: 40px minmax(0, 1fr) 168px 150px 96px; }
  .skeleton .item .bar { width: 50%; }
  .skeleton .item .short { width: 60px; }
  .skeleton .paper, .skeleton .sq, .skeleton .bar { animation: pulse 1.4s ease-in-out infinite; }
  @keyframes pulse { 50% { opacity: .55; } }

  .format { margin-top: 24px; }
  .type-pick { position: relative; }
  .type-pick .current { position: absolute; left: 16px; bottom: 10px; display: flex; pointer-events: none; }
  .type-pick :global(.bx--list-box__label) { padding-left: 30px; }
  .option { display: inline-flex; align-items: center; gap: 10px; }
  .format .hint { margin-top: 12px; font-size: 14px; color: var(--cds-text-secondary); }

  @media (max-width: 720px) {
    .listhead, .item { --cols: 40px minmax(0, 1fr) 48px; }
    .listhead .pick, .edited-head { display: none; }
    .item .owner, .item .edited { display: none; }
  }

  .empty { display: flex; flex-direction: column; align-items: center; padding: 40px 16px 96px; text-align: center; }
  .greeting { text-align: center; margin: 24px 0; }
  .empty h2 { margin-top: 32px; font-size: 20px; line-height: 28px; font-weight: 400; }
  .empty p { max-width: 420px; margin: 8px 0 28px; color: var(--cds-text-secondary); }
  .stack { position: relative; width: 128px; height: 148px; }
  .stack i { position: absolute; left: 16px; top: 8px; width: 96px; height: 124px; background: #fff; box-shadow: 0 1px 6px rgba(0, 0, 0, 0.18); }
  .stack i:nth-child(1) { transform: rotate(-9deg); background: #e8e8e8; }
  .stack i:nth-child(2) { transform: rotate(7deg); background: #f4f4f4; }
  .stack i:nth-child(3) { display: flex; flex-direction: column; gap: 8px; padding: 18px 14px; }
  .stack b { display: block; height: 4px; background: #c6c6c6; }
  .stack b:nth-child(1) { width: 55%; height: 6px; background: #8d8d8d; margin-bottom: 6px; }
  .stack b:nth-child(4) { width: 70%; }

  @media (prefers-reduced-motion: reduce) { .drop, .follow.enter:not(.waiting), .fresh .card, .fresh .item, .skeleton, .skeleton * { animation: none; } }
</style>
