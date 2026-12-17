<script lang="ts">
  // Templates: yours first (Share, Template link), then what others listed in the library. One search and filter for both.
  // Using one makes a new project and opens it asking for a name.
  import { untrack } from 'svelte';
  import { Modal, Search, Dropdown, InlineNotification, InlineLoading, TextArea, OverflowMenu, OverflowMenuItem } from 'carbon-components-svelte';
  import Thumb from './Thumb.svelte';
  import Add from 'carbon-icons-svelte/lib/Add.svelte';
  import TypeIcon from '../lib/TypeIcon.svelte';
  import { api, json, type LibraryTemplate } from '../lib/api';
  import { openProject } from '../lib/session';

  let { onclose }: { onclose: () => void } = $props();

  let query = $state('');
  let type = $state('any');
  let sort = $state('uses');
  let reload = $state(0);
  let data = $state<{ mine: LibraryTemplate[]; library: LibraryTemplate[] } | undefined>();
  let error = $state('');
  let note = $state('');
  let busy = $state('');

  const types = [{ id: 'any', text: 'All types' }, { id: 'latex', text: 'LaTeX' }, { id: 'typst', text: 'Typst' }, { id: 'markdown', text: 'Markdown' }];
  const sorts = [{ id: 'uses', text: 'Most used' }, { id: 'new', text: 'Newest' }];
  const listings = { none: 'Link only', named: 'In the library', anonymous: 'In the library, anonymous' } as const;

  // Search as you type, once typing pauses; the latest answer wins
  let seq = 0;
  $effect(() => {
    reload;
    const params = new URLSearchParams({ sort });
    if (query.trim()) params.set('q', query.trim());
    if (type !== 'any') params.set('type', type);
    const mine = ++seq;
    const delay = untrack(() => (data ? 250 : 0)); // reading data here would re-run this effect each time the answer arrives
    const timer = setTimeout(() => {
      api<{ mine: LibraryTemplate[]; library: LibraryTemplate[] }>(`/templates?${params}`).then(
        (rows) => mine === seq && (data = rows),
        (e) => mine === seq && ((error = (e as Error).message), (data ??= { mine: [], library: [] })),
      );
    }, delay);
    return () => clearTimeout(timer);
  });

  async function use(t: LibraryTemplate, own: boolean) {
    if (busy) return;
    busy = t.token;
    error = '';
    try {
      const { projectId } = await api<{ projectId: string }>(`/templates/${t.token}/use`, { method: 'POST' });
      api('/events', json('POST', { events: [{ name: 'template.used', props: { source: own ? 'mine' : 'library' } }] })).catch(() => {});
      onclose();
      openProject(projectId, t.name, '?name');
    } catch (e) {
      error = (e as Error).message;
      busy = '';
    }
  }

  async function copyLink(t: LibraryTemplate) {
    try {
      await navigator.clipboard.writeText(`${location.origin}/t/${t.token}`);
      note = 'Link copied';
    } catch {
      error = "Couldn't copy the link.";
    }
  }

  let deleting = $state<LibraryTemplate | undefined>();
  async function remove() {
    if (!deleting?.projectId || busy) return;
    busy = 'delete';
    try {
      await api(`/projects/${deleting.projectId}/template`, { method: 'DELETE' });
      deleting = undefined;
      reload++;
    } catch (e) {
      error = (e as Error).message;
    }
    busy = '';
  }

  let reporting = $state<LibraryTemplate | undefined>();
  let reason = $state('');
  async function report() {
    if (!reporting || !reason.trim() || busy) return;
    busy = 'report';
    try {
      await api(`/templates/${reporting.token}/report`, json('POST', { reason }));
      reporting = undefined;
      reason = '';
      note = "Thanks, we'll take a look.";
    } catch (e) {
      error = (e as Error).message;
    }
    busy = '';
  }

  const filtered = $derived(query.trim() !== '' || type !== 'any');
</script>

{#snippet card(t: LibraryTemplate, own: boolean, i: number)}
  <li class="card" style:--i={Math.min(i, 12)}>
    <button class="preview" class:busy={busy === t.token} aria-label={`Use ${t.name}`} disabled={!!busy} onclick={() => use(t, own)}>
      <Thumb src={t.hasThumb ? `/api/templates/${t.token}/thumbnail?v=${Date.parse(t.updatedAt)}` : ''} excerpt={t.excerpt} />
      <span class="use" aria-hidden="true"><Add size={24} /></span>
    </button>
    <div class="meta">
      <TypeIcon type={t.type} />
      <div class="info">
        <span class="name" title={t.name}>{t.name}</span>
        <span class="sub">
          {t.uses} {t.uses === 1 ? 'use' : 'uses'}{own && t.listing ? ` · ${listings[t.listing]}` : ''}{!own && t.author ? ` · by ${t.author}` : ''}
        </span>
      </div>
      <OverflowMenu flipped size="sm" iconDescription="More" disabled={!!busy}>
        {#if own}
          <OverflowMenuItem text="Copy link" on:click={() => copyLink(t)} />
          <OverflowMenuItem text="Delete template" danger on:click={() => (deleting = t)} />
        {:else}
          <OverflowMenuItem text="Report" danger on:click={() => ((reporting = t), (reason = ''))} />
        {/if}
      </OverflowMenu>
    </div>
  </li>
{/snippet}

<Modal open passiveModal size="lg" class="library" modalHeading="Templates" on:close={onclose}>
  <div class="controls">
    <div class="search"><Search size="lg" placeholder="Search templates" labelText="Search templates" bind:value={query} /></div>
    <div class="pick"><Dropdown size="lg" hideLabel labelText="Type" items={types} bind:selectedId={type} /></div>
    <div class="pick"><Dropdown size="lg" hideLabel labelText="Sort" items={sorts} bind:selectedId={sort} /></div>
  </div>

  {#if error}<InlineNotification kind="error" lowContrast title="Didn't work" subtitle={error} on:close={() => (error = '')} />{/if}
  {#if note}<InlineNotification kind="success" lowContrast title={note} on:close={() => (note = '')} />{/if}

  {#if !data}
    <InlineLoading description="Loading templates…" />
  {:else if !data.mine.length && !data.library.length}
    <div class="none">
      <h3>{filtered ? 'No template matches.' : 'No templates yet'}</h3>
      {#if !filtered}<p>Make one from any project: Share, Template link. Choose "In the library" to let others find it.</p>{/if}
    </div>
  {:else}
    {#if data.mine.length}
      <h3 class="section">Your templates</h3>
      <ul class="cards">{#each data.mine as t, i (t.token)}{@render card(t, true, i)}{/each}</ul>
    {/if}
    {#if data.mine.length && data.library.length}<hr class="sep" />{/if}
    {#if data.library.length}
      {#if data.mine.length}<h3 class="section">Shared by others</h3>{/if}
      <ul class="cards">{#each data.library as t, i (t.token)}{@render card(t, false, i)}{/each}</ul>
    {/if}
  {/if}
</Modal>

{#if reporting}
  <Modal open size="sm" modalHeading="Report this template" primaryButtonText="Send report" secondaryButtonText="Cancel" primaryButtonDisabled={!reason.trim() || !!busy}
    on:submit={report} on:click:button--secondary={() => (reporting = undefined)} on:close={() => (reporting = undefined)}>
    <p class="intro">“{reporting.name}”. What is wrong with it?</p>
    <TextArea labelText="Reason" placeholder="Spam, offensive, not what it says…" rows={4} maxlength={500} bind:value={reason} />
    <p class="intro small">We keep what you write and when, not who you are.</p>
  </Modal>
{/if}

{#if deleting}
  <Modal open danger size="xs" modalHeading={`Delete “${deleting.name}”?`} primaryButtonText="Delete" secondaryButtonText="Cancel" primaryButtonDisabled={!!busy}
    selectorPrimaryFocus=".bx--btn--secondary" on:submit={remove} on:click:button--secondary={() => (deleting = undefined)} on:close={() => (deleting = undefined)}>
    <p>The link stops working and it leaves the library. Projects already made from it are kept, and so is your own project.</p>
  </Modal>
{/if}

<style>
  .intro { margin-bottom: 16px; color: var(--cds-text-secondary); }
  .intro.small { margin: 8px 0 0; font-size: 12px; }
  .controls { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 24px; }
  .search { flex: 1 1 240px; }
  .pick { flex: 0 0 180px; }
  .section { font-size: 14px; font-weight: 600; line-height: 18px; margin: 0 0 16px; }
  .sep { border: 0; border-top: 1px solid var(--cds-border-subtle-01); margin: 32px 0 24px; }
  /* The same cards as the project list; a plus appears on the thumbnail on hover, and a click makes your copy */
  .cards { list-style: none; display: grid; grid-template-columns: repeat(auto-fill, minmax(188px, 1fr)); gap: 24px 20px; padding-bottom: 8px; }
  .card { display: flex; flex-direction: column; background: var(--cds-background); box-shadow: var(--surface-shadow); transition: box-shadow .15s;
    animation: rise .4s cubic-bezier(.2, .8, .2, 1) backwards; animation-delay: calc(120ms + var(--i) * 35ms); }
  .card:hover, .card:focus-within { box-shadow: 0 0 0 2px var(--cds-focus), var(--surface-shadow); }
  .preview { position: relative; display: block; width: 100%; padding: 0; border: 0; border-bottom: 1px solid var(--cds-border-subtle-01); background: #fff; cursor: pointer; outline: none; }
  .preview:disabled { cursor: default; }
  .use { position: absolute; left: 50%; top: 50%; display: grid; place-items: center; width: 48px; height: 48px; border-radius: 50%; background: var(--blue-bg); color: #fff;
    box-shadow: 0 2px 10px rgba(0, 0, 0, .3); opacity: 0; transform: translate(-50%, -50%) scale(.85); transition: opacity .15s, transform .15s; pointer-events: none; }
  .use :global(svg) { fill: currentColor; }
  .preview:hover .use, .preview:focus-visible .use { opacity: 1; transform: translate(-50%, -50%); }
  .preview.busy .use { opacity: 1; animation: pulse 1s ease-in-out infinite; }
  @keyframes pulse { 50% { opacity: .5; } }
  .meta { display: flex; align-items: flex-start; gap: 10px; padding: 12px 0 12px 12px; }
  .meta :global(.type-icon) { margin-top: 2px; }
  .meta :global(.bx--overflow-menu) { width: 32px; height: 40px; flex: none; }
  .info { flex: 1; min-width: 0; }
  .name { display: block; line-height: 20px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 14px; }
  .sub { display: block; margin-top: 2px; font-size: 12px; color: var(--cds-text-helper); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  /* A centred dialog with margins, not the whole window; no empty strip on the right (Carbon reserves 20% there) */
  :global(.library .bx--modal-container) { width: min(1056px, calc(100vw - 48px)); max-width: none; height: auto; max-height: calc(100vh - 96px); }
  /* min-height 0: the grid row may shrink below its content, so the content scrolls inside the dialog instead of running off the window */
  :global(.library .bx--modal-content) { padding-right: 1rem; margin-bottom: 0; min-height: 0; overflow-y: auto; }
  /* The modal itself: a short rise and a slight grow, then the cards follow one after another */
  :global(.library .bx--modal-container) { animation: pop .3s cubic-bezier(.2, .8, .2, 1) backwards; }
  @keyframes pop { from { opacity: 0; transform: translateY(16px) scale(.98); } }
  @keyframes rise { from { opacity: 0; transform: translateY(10px); } }
  @media (prefers-reduced-motion: reduce) { .card, :global(.library .bx--modal-container) { animation: none; } .use { transition: none; animation: none; } }
  .none { padding: 48px 0; text-align: center; color: var(--cds-text-secondary); }
  .none h3 { font-size: 16px; font-weight: 600; margin-bottom: 8px; color: var(--cds-text-primary); }
</style>
