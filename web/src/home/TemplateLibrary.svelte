<script lang="ts">
  // The template library: what people chose to list (Share, Template link, Who can find it). Using one makes a new project and opens it asking for a name.
  import { untrack } from 'svelte';
  import { Modal, Search, Dropdown, Button, InlineNotification, InlineLoading, TextArea } from 'carbon-components-svelte';
  import Thumb from './Thumb.svelte';
  import TypeIcon from '../lib/TypeIcon.svelte';
  import { api, json, type LibraryTemplate } from '../lib/api';
  import { openProject } from '../lib/session';

  let { onclose }: { onclose: () => void } = $props();

  let query = $state('');
  let type = $state('any');
  let sort = $state('uses');
  let items = $state<LibraryTemplate[] | undefined>();
  let error = $state('');
  let busy = $state('');

  const types = [{ id: 'any', text: 'All types' }, { id: 'latex', text: 'LaTeX' }, { id: 'typst', text: 'Typst' }, { id: 'markdown', text: 'Markdown' }];
  const sorts = [{ id: 'uses', text: 'Most used' }, { id: 'new', text: 'Newest' }];

  // Search as you type, once typing pauses; the latest answer wins
  let seq = 0;
  $effect(() => {
    const params = new URLSearchParams({ sort });
    if (query.trim()) params.set('q', query.trim());
    if (type !== 'any') params.set('type', type);
    const mine = ++seq;
    const delay = untrack(() => (items ? 250 : 0)); // reading items here would re-run this effect each time the answer arrives
    const timer = setTimeout(() => {
      api<LibraryTemplate[]>(`/templates?${params}`).then(
        (rows) => mine === seq && (items = rows),
        (e) => mine === seq && ((error = (e as Error).message), (items ??= [])),
      );
    }, delay);
    return () => clearTimeout(timer);
  });

  async function use(t: LibraryTemplate) {
    if (busy) return;
    busy = t.token;
    error = '';
    try {
      const { projectId } = await api<{ projectId: string }>(`/templates/${t.token}/use`, { method: 'POST' });
      api('/events', json('POST', { events: [{ name: 'template.used', props: { source: 'library' } }] })).catch(() => {});
      onclose();
      openProject(projectId, t.name, '?name');
    } catch (e) {
      error = (e as Error).message;
      busy = '';
    }
  }

  let reporting = $state<LibraryTemplate | undefined>();
  let reason = $state('');
  let sent = $state(false);
  async function report() {
    if (!reporting || !reason.trim() || busy) return;
    busy = 'report';
    try {
      await api(`/templates/${reporting.token}/report`, json('POST', { reason }));
      reporting = undefined;
      reason = '';
      sent = true;
    } catch (e) {
      error = (e as Error).message;
    }
    busy = '';
  }
</script>

<Modal open passiveModal size="lg" class="library" modalHeading="Templates" on:close={onclose}>
  <p class="intro">Start from a template someone shared. You get your own copy to change as you like.</p>
  <div class="controls">
    <div class="search"><Search size="lg" placeholder="Search templates" labelText="Search templates" bind:value={query} /></div>
    <div class="pick"><Dropdown size="lg" hideLabel labelText="Type" items={types} bind:selectedId={type} /></div>
    <div class="pick"><Dropdown size="lg" hideLabel labelText="Sort" items={sorts} bind:selectedId={sort} /></div>
  </div>

  {#if error}<InlineNotification kind="error" lowContrast title="Didn't work" subtitle={error} on:close={() => (error = '')} />{/if}
  {#if sent}<InlineNotification kind="success" lowContrast title="Thanks" subtitle="We'll take a look." on:close={() => (sent = false)} />{/if}

  {#if !items}
    <InlineLoading description="Loading templates…" />
  {:else if !items.length}
    <div class="none">
      <h3>{query.trim() || type !== 'any' ? 'No template matches.' : 'No templates yet'}</h3>
      {#if !query.trim() && type === 'any'}<p>Share one yourself: open a project, then Share, Template link, and choose "In the library".</p>{/if}
    </div>
  {:else}
    <ul class="cards">
      {#each items as t, i (t.token)}
        <li class="card" style:--i={Math.min(i, 12)}>
          <div class="preview"><Thumb src={t.hasThumb ? `/api/templates/${t.token}/thumbnail?v=${Date.parse(t.updatedAt)}` : ''} excerpt={t.excerpt} /></div>
          <div class="meta">
            <TypeIcon type={t.type} />
            <div class="info">
              <span class="name" title={t.name}>{t.name}</span>
              <span class="sub">{t.uses} {t.uses === 1 ? 'use' : 'uses'}{t.author ? ` · by ${t.author}` : ''}</span>
            </div>
          </div>
          <div class="actions">
            <Button class="btn-blue use" size="small" disabled={!!busy} on:click={() => use(t)}>{busy === t.token ? 'Opening…' : 'Use'}</Button>
            <Button kind="ghost" size="small" class="report" disabled={!!busy} on:click={() => ((reporting = t), (reason = ''))}>Report</Button>
          </div>
        </li>
      {/each}
    </ul>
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

<style>
  .intro { margin-bottom: 16px; color: var(--cds-text-secondary); }
  .intro.small { margin: 8px 0 0; font-size: 12px; }
  .controls { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 24px; }
  .search { flex: 1 1 240px; }
  .pick { flex: 0 0 180px; }
  .cards { list-style: none; display: grid; grid-template-columns: repeat(auto-fill, minmax(176px, 1fr)); gap: 24px 20px; padding-bottom: 8px; }
  .card { display: flex; flex-direction: column; background: var(--cds-background); box-shadow: var(--surface-shadow); transition: box-shadow .15s;
    animation: rise .4s cubic-bezier(.2, .8, .2, 1) backwards; animation-delay: calc(120ms + var(--i) * 35ms); }
  .card:hover, .card:focus-within { box-shadow: 0 0 0 2px var(--cds-focus), var(--surface-shadow); }
  .preview { border-bottom: 1px solid var(--cds-border-subtle-01); background: #fff; }
  .meta { display: flex; align-items: flex-start; gap: 10px; padding: 12px 12px 4px; }
  .meta :global(.type-icon) { margin-top: 2px; }
  .info { flex: 1; min-width: 0; }
  .name { display: block; line-height: 20px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 14px; }
  .sub { display: block; margin-top: 2px; font-size: 12px; color: var(--cds-text-helper); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .actions { display: flex; align-items: center; gap: 4px; padding: 8px 8px 12px 12px; }
  /* Carbon buttons keep room for an icon on the right; here the label fills the button */
  .actions :global(.use) { flex: 1; min-width: 0; max-width: none; padding-right: 16px; justify-content: center; }
  .actions :global(.report), .actions :global(.report:hover), .actions :global(.report:focus), .actions :global(.report:active) { color: var(--cds-text-secondary); }
  .actions :global(.report:hover) { color: var(--cds-text-primary); }
  .actions :global(.report) { flex: none; padding-right: 16px; }
  /* A centred dialog with margins, not the whole window; no empty strip on the right (Carbon reserves 20% there) */
  :global(.library .bx--modal-container) { width: min(1056px, calc(100vw - 48px)); max-width: none; height: auto; max-height: calc(100vh - 96px); }
  /* min-height 0: the grid row may shrink below its content, so the content scrolls inside the dialog instead of running off the window */
  :global(.library .bx--modal-content) { padding-right: 1rem; margin-bottom: 0; min-height: 0; overflow-y: auto; }
  /* The modal itself: a short rise and a slight grow, then the cards follow one after another */
  :global(.library .bx--modal-container) { animation: pop .3s cubic-bezier(.2, .8, .2, 1) backwards; }
  @keyframes pop { from { opacity: 0; transform: translateY(16px) scale(.98); } }
  @keyframes rise { from { opacity: 0; transform: translateY(10px); } }
  @media (prefers-reduced-motion: reduce) { .card, :global(.library .bx--modal-container) { animation: none; } }
  .none { padding: 48px 0; text-align: center; color: var(--cds-text-secondary); }
  .none h3 { font-size: 16px; font-weight: 600; margin-bottom: 8px; color: var(--cds-text-primary); }
</style>
