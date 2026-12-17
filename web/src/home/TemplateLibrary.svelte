<script lang="ts">
  // Templates: yours first (Share, Template link), then what others listed in the library. One search and filter for both.
  // Using one makes a new project and opens it asking for a name.
  import { untrack } from 'svelte';
  import { Modal, Search, Dropdown, InlineNotification, TextArea } from 'carbon-components-svelte';
  import OverflowMenuVertical from 'carbon-icons-svelte/lib/OverflowMenuVertical.svelte';
  import Thumb from './Thumb.svelte';
  import TypeIcon from '../lib/TypeIcon.svelte';
  import { api, json, type LibraryTemplate } from '../lib/api';
  import { openProject } from '../lib/session';

  let { onclose }: { onclose: () => void } = $props();

  let query = $state('');
  let type = $state('any');
  let sort = $state('uses');
  let reload = $state(0);
  let error = $state('');
  let note = $state('');
  let busy = $state('');
  let menuFor = $state('');
  let reported = $state<string[]>([]); // this visit: one report per template

  const types = [{ id: 'any', text: 'All types' }, { id: 'latex', text: 'LaTeX' }, { id: 'typst', text: 'Typst' }, { id: 'markdown', text: 'Markdown' }];
  const sorts = [{ id: 'uses', text: 'Most used' }, { id: 'new', text: 'Newest' }];
  const listings = { none: 'Link only', named: 'Listed', anonymous: 'Listed, anonymous' } as const;
  const listingTitles = { none: 'Only people with the link can find it', named: 'In the library, with your name', anonymous: 'In the library, without your name' } as const;

  // Each half is fetched once and searched here, so typing never waits for the server; yours arrive first
  let mineAll = $state<LibraryTemplate[] | undefined>();
  let libAll = $state<LibraryTemplate[] | undefined>();
  $effect(() => {
    reload;
    const part = (scope: 'mine' | 'library') => api<{ mine: LibraryTemplate[]; library: LibraryTemplate[] }>(`/templates?sort=new&scope=${scope}`).then((r) => r[scope]);
    part('mine').then((r) => (mineAll = r), (e) => ((error = (e as Error).message), (mineAll ??= [])));
    part('library').then((r) => (libAll = r), (e) => ((error = (e as Error).message), (libAll ??= [])));
  });

  // The cards appear once the dialog has finished opening; a section's first showing animates, later filtering doesn't
  let ready = $state(false);
  let mineStill = $state(false);
  let libStill = $state(false);
  $effect(() => {
    const t = setTimeout(() => (ready = true), 260);
    return () => clearTimeout(t);
  });
  $effect(() => {
    if (!(ready && mineAll)) return;
    const t = setTimeout(() => (mineStill = true), 1100);
    return () => clearTimeout(t);
  });
  $effect(() => {
    if (!(ready && libAll)) return;
    const t = setTimeout(() => (libStill = true), 1100);
    return () => clearTimeout(t);
  });

  function pick(list: LibraryTemplate[]) {
    const q = query.trim().toLowerCase();
    return list
      .filter((t) => (type === 'any' || t.type === type) && (!q || t.name.toLowerCase().includes(q) || (t.author ?? '').toLowerCase().includes(q)))
      .sort((a, b) => (sort === 'uses' ? b.uses - a.uses : 0) || Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  }
  const mine = $derived(ready && mineAll ? pick(mineAll) : undefined);
  const library = $derived(ready && libAll ? pick(libAll) : undefined);

  let confirming = $state<{ t: LibraryTemplate; own: boolean } | undefined>();
  async function use(t: LibraryTemplate, own: boolean) {
    if (busy) return;
    confirming = undefined;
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
      setTimeout(() => (note = ''), 4000);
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
      reported = [...reported, reporting.token];
      reporting = undefined;
      reason = '';
      note = "Thanks, we'll take a look.";
      setTimeout(() => (note = ''), 4000);
    } catch (e) {
      error = (e as Error).message;
    }
    busy = '';
  }

  const filtered = $derived(query.trim() !== '' || type !== 'any');
</script>

{#snippet item(text: string, run: () => void, danger = false, disabled = false)}
  <li class="bx--overflow-menu-options__option" class:bx--overflow-menu-options__option--danger={danger} role="none">
    <button class="bx--overflow-menu-options__btn" role="menuitem" {disabled} onclick={() => ((menuFor = ''), run())}><span class="bx--overflow-menu-options__option-content">{text}</span></button>
  </li>
{/snippet}

{#snippet ghosts()}
  <ul class="cards" aria-busy="true" aria-label="Loading templates">{#each Array(4) as _, i (i)}<li class="card ghost"><div class="paper"></div><div class="line"></div></li>{/each}</ul>
{/snippet}

{#snippet card(t: LibraryTemplate, own: boolean, i: number)}
  <li class="card" style:--i={Math.min(i, 12)}>
    <button class="preview" class:busy={busy === t.token} aria-label={`Use ${t.name}`} disabled={!!busy} onclick={() => (confirming = { t, own })}>
      <Thumb src={t.hasThumb ? `/api/templates/${t.token}/thumbnail?v=${Date.parse(t.updatedAt)}` : ''} excerpt={t.excerpt} />
      {#if own && t.listing}<span class="badge" title={listingTitles[t.listing]}>{listings[t.listing]}</span>{/if}
    </button>
    <div class="meta">
      <TypeIcon type={t.type} />
      <div class="info">
        <span class="name" title={t.name}>{t.name}</span>
        <span class="sub">
          {t.uses} {t.uses === 1 ? 'use' : 'uses'}{!own && t.author ? ` · by ${t.author}` : ''}
        </span>
      </div>
      <div class="more">
        <button class="bx--overflow-menu bx--overflow-menu--sm" aria-label="More" aria-haspopup="menu" aria-expanded={menuFor === t.token} disabled={!!busy}
          onclick={(e) => { e.stopPropagation(); menuFor = menuFor === t.token ? '' : t.token; }}>
          <OverflowMenuVertical class="bx--overflow-menu__icon" />
        </button>
        {#if menuFor === t.token}
          <ul class="bx--overflow-menu-options bx--overflow-menu--flip bx--overflow-menu-options--sm bx--overflow-menu-options--open" role="menu">
            {#if own}
              {@render item('Copy link', () => copyLink(t))}
              {@render item('Delete template', () => (deleting = t), true)}
            {:else}
              {#if reported.includes(t.token)}{@render item('Reported', () => {}, false, true)}{:else}{@render item('Report', () => ((reporting = t), (reason = '')), true)}{/if}
            {/if}
          </ul>
        {/if}
      </div>
    </div>
  </li>
{/snippet}

<svelte:window onclick={() => (menuFor = '')} onkeydown={(e) => e.key === 'Escape' && menuFor && (menuFor = '')} />

<Modal open passiveModal size="lg" class="library" modalHeading="Templates" on:close={onclose}>
  <div class="controls">
    <div class="search"><Search size="xl" placeholder="Search templates" labelText="Search templates" bind:value={query} /></div>
    <div class="pick"><Dropdown size="lg" hideLabel labelText="Type" items={types} bind:selectedId={type} /></div>
    <div class="pick"><Dropdown size="lg" hideLabel labelText="Sort" items={sorts} bind:selectedId={sort} /></div>
  </div>


  {#if !mine && !library}
    {@render ghosts()}
  {:else if mine && library && !mine.length && !library.length}
    <div class="none">
      <h3>{filtered ? 'No template matches.' : 'No templates yet'}</h3>
      {#if !filtered}<p>Make one from any project: Share, Template link. Choose "In the library" to let others find it.</p>{/if}
    </div>
  {:else}
    {#if mine?.length}
      <h3 class="section">Your templates</h3>
      <ul class="cards" class:still={mineStill}>{#each mine as t, i (t.token)}{@render card(t, true, i)}{/each}</ul>
    {/if}
    {#if mine?.length && (!library || library.length)}<hr class="sep" />{/if}
    {#if mine?.length && (!library || library.length)}<h3 class="section">Shared by others</h3>{/if}
    {#if !library}
      {@render ghosts()}
    {:else if library.length}
      <ul class="cards" class:still={libStill}>{#each library as t, i (t.token)}{@render card(t, false, i)}{/each}</ul>
    {/if}
  {/if}
  <div class="toasts">
    {#if error}<InlineNotification kind="error" lowContrast title="Didn't work" subtitle={error} on:close={() => (error = '')} />{/if}
    {#if note}<InlineNotification kind="success" lowContrast title={note} on:close={() => (note = '')} />{/if}
  </div>
</Modal>

{#if confirming}
  <Modal preventCloseOnClickOutside={false} open size="xs" class="modal-blue" modalHeading={`Use “${confirming.t.name}”?`} primaryButtonText="Make my copy" secondaryButtonText="Cancel"
    on:submit={() => use(confirming!.t, confirming!.own)} on:click:button--secondary={() => (confirming = undefined)} on:close={() => (confirming = undefined)}>
    <p>This makes your own copy as a new project. You'll name it next.</p>
  </Modal>
{/if}

{#if reporting}
  <Modal preventCloseOnClickOutside={false} open size="sm" modalHeading="Report this template" primaryButtonText="Send report" secondaryButtonText="Cancel" primaryButtonDisabled={!reason.trim() || !!busy}
    on:submit={report} on:click:button--secondary={() => (reporting = undefined)} on:close={() => (reporting = undefined)}>
    <p class="intro">“{reporting.name}”. What is wrong with it?</p>
    <TextArea labelText="Reason" placeholder="Spam, offensive, not what it says…" rows={4} maxlength={500} bind:value={reason} />
    <p class="intro small">We keep what you write and when, not who you are.</p>
  </Modal>
{/if}

{#if deleting}
  <Modal preventCloseOnClickOutside={false} open danger size="xs" modalHeading={`Delete “${deleting.name}”?`} primaryButtonText="Delete" secondaryButtonText="Cancel" primaryButtonDisabled={!!busy}
    selectorPrimaryFocus=".bx--btn--secondary" on:submit={remove} on:click:button--secondary={() => (deleting = undefined)} on:close={() => (deleting = undefined)}>
    <p>The link stops working and it leaves the library. Projects already made from it are kept, and so is your own project.</p>
  </Modal>
{/if}

<style>
  /* Notices float at the bottom of the scrolling list instead of pushing the cards down */
  .toasts { position: sticky; bottom: 0; z-index: 2; display: flex; flex-direction: column; gap: 8px; pointer-events: none; }
  .toasts :global(.bx--inline-notification) { pointer-events: auto; max-width: none; margin: 0; box-shadow: 0 4px 16px rgba(0, 0, 0, .25); }
  .intro { margin-bottom: 16px; color: var(--cds-text-secondary); }
  .intro.small { margin: 8px 0 0; font-size: 12px; }
  .controls { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 24px; }
  .search { flex: 1 1 240px; }
  .pick { flex: 0 0 180px; }
  .section { font-size: 14px; font-weight: 600; line-height: 18px; margin: 0 0 16px; }
  .sep { border: 0; border-top: 1px solid var(--cds-border-subtle-01); margin: 32px 0 24px; }
  /* The same cards as the project list; a click on one asks first, then makes your copy */
  .cards { list-style: none; display: grid; grid-template-columns: repeat(auto-fill, minmax(188px, 1fr)); gap: 24px 20px; padding-bottom: 8px; }
  .card { display: flex; flex-direction: column; background: var(--cds-background); box-shadow: var(--surface-shadow); transition: box-shadow .15s;
    animation: rise .4s cubic-bezier(.2, .8, .2, 1) backwards; animation-delay: calc(120ms + var(--i) * 35ms); }
  .card:hover, .card:focus-within { box-shadow: 0 0 0 2px var(--card-ring), var(--surface-shadow); }
  .preview { position: relative; display: block; width: 100%; padding: 0; border: 0; border-bottom: 1px solid var(--cds-border-subtle-01); background: #fff; cursor: pointer; outline: none; }
  .preview:disabled { cursor: default; }
  .preview.busy { opacity: .6; }
  /* Your own templates say who can find them, on the thumbnail where there is room */
  .badge { position: absolute; top: 8px; left: 8px; padding: 2px 8px; background: rgba(22, 22, 22, .82); color: #fff; font-size: 12px; line-height: 16px; }
  .meta { display: flex; align-items: flex-start; gap: 10px; padding: 12px 0 12px 12px; }
  .meta :global(.type-icon) { margin-top: 2px; }
  .meta :global(.bx--overflow-menu) { width: 32px; height: 40px; flex: none; }
  .info { flex: 1; min-width: 0; }
  .name { display: block; line-height: 20px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 14px; }
  /* Our own small menu (Carbon's flips upward near the window's bottom): always opens below the button */
  .more { position: relative; }
  .more :global(.bx--overflow-menu-options) { top: 100%; left: auto; right: 0; }
  .sub { display: block; margin-top: 2px; font-size: 12px; color: var(--cds-text-helper); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  /* A centred dialog with margins, not the whole window; no empty strip on the right (Carbon reserves 20% there) */
  :global(.library .bx--modal-container) { width: min(1056px, calc(100vw - 48px)); max-width: none; height: calc(100vh - 96px); max-height: 760px; }
  /* min-height 0: the grid row may shrink below its content, so the content scrolls inside the dialog instead of running off the window */
  :global(.library .bx--modal-content) { padding: 0 32px 24px; margin-bottom: 0; min-height: 0; overflow-y: auto; }
  :global(.library .bx--modal-header) { padding: 24px 32px 16px; }
  /* The dialog opens like every other (Carbon's own transition); the cards then follow one after another */
  .cards.still .card, .ghost { animation: none; }
  @keyframes rise { from { opacity: 0; transform: translateY(10px); } }
  @media (prefers-reduced-motion: reduce) { .card, .ghost .paper, .ghost .line { animation: none; } }
  /* Grey stand-ins for the cards while the list loads */
  .ghost { box-shadow: none; border: 1px solid var(--cds-border-subtle-01); }
  .ghost .paper { aspect-ratio: 3 / 4; background: var(--cds-layer-hover-01); animation: pulse 1.2s ease-in-out infinite; }
  .ghost .line { height: 12px; margin: 14px 12px 16px; width: 60%; background: var(--cds-layer-hover-01); animation: pulse 1.2s ease-in-out infinite; }
  @keyframes pulse { 50% { opacity: .5; } }
  .none { padding: 48px 0; text-align: center; color: var(--cds-text-secondary); }
  .none h3 { font-size: 16px; font-weight: 600; margin-bottom: 8px; color: var(--cds-text-primary); }
</style>
