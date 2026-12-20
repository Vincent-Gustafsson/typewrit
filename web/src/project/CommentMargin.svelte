<script lang="ts">
  // The comment cards beside the editor, each level with its text. `marks` says where each one's text is on screen
  // (the editor reports it on every scroll); cards that would overlap are pushed apart, the selected one stays level.
  // In a narrow editor (`narrow`) there is no column: only the selected card floats over the text.
  import { ago, DRAFT, type CommentItem } from '../lib/comments';
  import { hexOf, initialsOf } from '../lib/people';
  import { Button, ContextMenu, ContextMenuOption, Tile } from 'carbon-components-svelte';
  import OverflowMenuVertical from 'carbon-icons-svelte/lib/OverflowMenuVertical.svelte';
  import Checkmark from 'carbon-icons-svelte/lib/Checkmark.svelte';
  import SendAlt from 'carbon-icons-svelte/lib/SendAlt.svelte';
  import { tick } from 'svelte';

  let { items, marks, selected, dark, me, isOwner, narrow, lost, onselect, onsubmit, oncancel, onreply, onresolve, ondelete }: {
    items: CommentItem[]; marks: Record<string, number>; selected?: string; dark: boolean; me: string; isOwner: boolean; narrow: boolean; lost: string[];
    onselect: (id: string) => void; onsubmit: (text: string) => void; oncancel: () => void;
    onreply: (id: string, text: string) => void; onresolve: (id: string, resolved: boolean) => void; ondelete: (id: string) => void;
  } = $props();

  const GAP = 8;
  let heights = $state<Record<string, number>>({});
  let H = $state(0); // this column's height: cards are kept inside it
  const shown = $derived(narrow ? items.filter((c) => c.id === selected || c.id === DRAFT) : items);
  // Top of each card: its text's line, or pushed down by the card above. The selected card stays level with its
  // text and the others move around it.
  const tops = $derived.by(() => {
    const list = shown.filter((c) => c.id in marks).sort((a, b) => marks[a.id] - marks[b.id]);
    const h = (c: CommentItem) => heights[c.id] ?? 80;
    const out: Record<string, number> = {};
    const at = list.findIndex((c) => c.id === selected || c.id === DRAFT);
    const k = at < 0 ? 0 : at;
    let floor = -Infinity;
    for (let i = k; i < list.length; i++) {
      out[list[i].id] = Math.max(marks[list[i].id], floor);
      floor = out[list[i].id] + h(list[i]) + GAP;
    }
    let ceil = list[k] ? out[list[k].id] : Infinity;
    for (let i = k - 1; i >= 0; i--) {
      out[list[i].id] = Math.min(marks[list[i].id], ceil - h(list[i]) - GAP);
      ceil = out[list[i].id];
    }
    // Nothing hangs below the bottom edge (the editor can't scroll past its last line): push up, from the last card
    if (H) {
      let limit = H - GAP;
      for (let i = list.length - 1; i >= 0; i--) {
        out[list[i].id] = Math.min(out[list[i].id], limit - h(list[i]));
        limit = out[list[i].id] - GAP;
      }
    }
    return out;
  });

  let draft = $state('');
  const drafting = $derived(items.some((c) => c.id === DRAFT));
  $effect(() => { if (!drafting) draft = ''; });
  let reply = $state('');
  $effect(() => { void selected; reply = ''; });

  const focusNow = (node: HTMLElement) => node.focus();
  // Grows with what is typed, like Google Docs
  const grow = (node: HTMLTextAreaElement, _value: string) => {
    const fit = () => { node.style.height = 'auto'; node.style.height = `${node.scrollHeight}px`; };
    fit();
    return { update: fit };
  };
  const height = (node: HTMLElement, id: string) => {
    const ro = new ResizeObserver(() => (heights[id] = node.offsetHeight));
    ro.observe(node);
    return { destroy: () => ro.disconnect() };
  };
  // A long thread scrolls inside its card; a new reply scrolls it to the end
  const toEnd = (node: HTMLElement, _n: number) => ({ update: () => { node.scrollTop = node.scrollHeight; } });
  // The ⋮ menu (Delete) of the selected card
  let moreBtns = $state<Record<string, HTMLButtonElement | HTMLAnchorElement | null>>({});
  let moreFor = $state<string>();
  let moreX = $state(0);
  let moreY = $state(0);
  async function openMore(id: string) {
    const r = moreBtns[id]!.getBoundingClientRect();
    moreX = r.right - 160;
    moreY = r.bottom;
    moreFor = id;
    await tick();
    const w = Array.from(document.querySelectorAll<HTMLElement>('.bx--menu--open')).pop()?.offsetWidth;
    if (w) moreX = r.right - w;
  }
  const send = () => draft.trim() && onsubmit(draft.trim());
  const sendReply = (id: string) => {
    if (!reply.trim()) return;
    onreply(id, reply.trim());
    reply = '';
  };
</script>

<aside class="margin" class:overlay={narrow} aria-label="Comments" bind:clientHeight={H}>
  {#each shown as c (c.id)}
    {#if c.id in tops}
      {@const on = c.id === selected}
      <div class="slot" style:top="{tops[c.id]}px" use:height={c.id}>
      <Tile class={on || c.id === DRAFT ? 'card sel' : 'card'} on:click={() => c.id !== DRAFT && onselect(c.id)}>
        {#if c.id === DRAFT}
        <div class="who">
          <span class="av" style:background={hexOf(c.authorId, dark)}>{initialsOf(c.authorName)}</span>
          <b>{c.authorName}</b>
        </div>
        {/if}
        {#if c.id === DRAFT}
          <textarea use:focusNow use:grow={draft} bind:value={draft} rows="1" placeholder="Write a comment…"
            onkeydown={(e) => { if (e.key === 'Escape') oncancel(); else if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } }}></textarea>
          <div class="acts">
            <Button size="small" kind="ghost" disabled={!draft.trim()} on:click={send}>Comment</Button>
            <Button class="neutral" size="small" kind="ghost" on:click={oncancel}>Cancel</Button>
          </div>
        {:else}
          {#if lost.includes(c.id)}<p class="lost">The commented text was removed{c.quote ? `: “${c.quote}”` : ''}</p>{/if}
          <div class="thread" use:toEnd={c.replies.length}>
          <div class="who">
            <span class="av" style:background={hexOf(c.authorId, dark)}>{initialsOf(c.authorName)}</span>
            <b>{c.authorName}</b><span class="when">{ago(c.at)}</span>
          </div>
          <p class="text">{c.text}</p>
          {#each c.replies as r (r.id)}
            <div class="reply">
              <div class="who">
                <span class="av" style:background={hexOf(r.authorId, dark)}>{initialsOf(r.authorName)}</span>
                <b>{r.authorName}</b><span class="when">{ago(r.at)}</span>
              </div>
              <p class="text">{r.text}</p>
            </div>
          {/each}
          </div>
          {#if on}
            <textarea use:grow={reply} bind:value={reply} rows="1" placeholder="Reply…"
              onkeydown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); sendReply(c.id); } }}></textarea>
            <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
            <div class="acts" onclick={(e) => e.stopPropagation()}>
              <Button class="neutral" size="small" kind="ghost" iconOnly icon={Checkmark} iconDescription="Resolve" tooltipPosition="top" on:click={() => onresolve(c.id, true)} />
              <Button size="small" kind="ghost" iconOnly icon={SendAlt} iconDescription="Reply" tooltipPosition="top" disabled={!reply.trim()} on:click={() => sendReply(c.id)} />
              {#if c.authorId === me || isOwner}
                <span class="grow"></span>
                <Button size="small" kind="ghost" iconOnly icon={OverflowMenuVertical} iconDescription="More" tooltipPosition="top"
                  bind:ref={moreBtns[c.id]} on:click={() => openMore(c.id)} />
                <ContextMenu target={moreBtns[c.id]} open={moreFor === c.id} on:close={() => (moreFor = undefined)} bind:x={moreX} bind:y={moreY}>
                  <ContextMenuOption kind="danger" labelText="Delete" on:click={() => { moreFor = undefined; ondelete(c.id); }} />
                </ContextMenu>
              {/if}
            </div>
          {/if}
        {/if}
      </Tile>
      </div>
    {/if}
  {/each}
</aside>

<style>
  .margin { position: relative; flex: none; width: 260px; overflow: hidden; border-left: 1px solid var(--divider); background: var(--cds-layer-01); }
  .margin.overlay { position: absolute; inset: 0; width: auto; border: 0; background: none; pointer-events: none; }
  .overlay .slot { pointer-events: auto; left: auto; right: 16px; }
  .margin.overlay :global(.card) { box-shadow: 0 4px 16px #0005; }
  .slot { position: absolute; left: 20px; width: 220px; transition: top 120ms ease; }
  .slot :global(.card) { min-height: 0; padding: 10px 12px; cursor: pointer; background: var(--cds-layer-02, var(--cds-background)); border: 1px solid var(--divider); box-shadow: 0 1px 3px #0003; }
  .slot :global(.card.sel) { border-color: var(--cds-border-strong-01, var(--cds-text-secondary)); box-shadow: 0 2px 10px #0005; }
  .grow { flex: 1; }
  .thread { max-height: 220px; overflow-y: auto; margin-right: -6px; padding-right: 6px; }
  .acts :global(.neutral.bx--btn), .acts :global(.neutral.bx--btn:hover) { color: var(--cds-text-primary); }
  .who { display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--cds-text-secondary); }
  .who b { color: var(--cds-text-primary); font-weight: 600; }
  .when { margin-left: auto; }
  .av { width: 22px; height: 22px; flex: none; border-radius: 50%; display: grid; place-items: center; font-size: 11px; font-weight: 600; color: #fff; }
  .text { margin: 6px 0 0; font-size: 13px; line-height: 1.4; white-space: pre-wrap; overflow-wrap: anywhere; color: var(--cds-text-primary); }
  .lost { margin: 6px 0 0; font-size: 11px; line-height: 1.35; color: var(--cds-text-helper); overflow: hidden; text-overflow: ellipsis; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; }
  .reply { margin-top: 10px; padding-top: 8px; border-top: 1px solid color-mix(in srgb, var(--cds-text-primary) 22%, transparent); }
  textarea {
    width: 100%; margin-top: 8px; padding: 6px 8px; resize: none; overflow: hidden; display: block; font: inherit; font-size: 13px; color: var(--cds-text-primary);
    background: var(--cds-field-01, transparent); border: 1px solid var(--divider); border-radius: 4px; outline: none;
  }
  textarea:focus { border-color: var(--cds-focus); }
  .acts { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
  /* Carbon's buttons keep room for an icon on the right: not needed here */
  .acts :global(.bx--btn) { min-width: 0; max-width: none; min-height: 0; height: 24px; padding: 0 8px; font-size: 12px; }
  @media (prefers-reduced-motion: reduce) { .slot { transition: none; } }
</style>
