<script lang="ts">
  // The comment cards beside the editor, each level with its text. `marks` says where each one's text is on screen
  // (the editor reports it on every scroll); cards that would overlap are pushed apart, the selected one stays level.
  // In a narrow editor (`narrow`) there is no column: only the selected card floats over the text.
  import { ago, DRAFT, type CommentItem } from '../lib/comments';
  import { hexOf, initialsOf } from '../lib/people';

  let { items, marks, selected, dark, me, isOwner, narrow, lost, onselect, onsubmit, oncancel, onreply, onresolve, ondelete }: {
    items: CommentItem[]; marks: Record<string, number>; selected?: string; dark: boolean; me: string; isOwner: boolean; narrow: boolean; lost: string[];
    onselect: (id: string) => void; onsubmit: (text: string) => void; oncancel: () => void;
    onreply: (id: string, text: string) => void; onresolve: (id: string, resolved: boolean) => void; ondelete: (id: string) => void;
  } = $props();

  const GAP = 8;
  let heights = $state<Record<string, number>>({});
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
  const send = () => draft.trim() && onsubmit(draft.trim());
  const sendReply = (id: string) => {
    if (!reply.trim()) return;
    onreply(id, reply.trim());
    reply = '';
  };
</script>

<aside class="margin" class:overlay={narrow} aria-label="Comments">
  {#each shown as c (c.id)}
    {#if c.id in tops}
      {@const on = c.id === selected}
      <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
      <div class="card" class:sel={on || c.id === DRAFT} style:top="{tops[c.id]}px" use:height={c.id}
        onclick={() => c.id !== DRAFT && onselect(c.id)}>
        <div class="who">
          <span class="av" style:background={hexOf(c.authorId, dark)}>{initialsOf(c.authorName)}</span>
          <b>{c.authorName}</b>
          {#if c.id !== DRAFT}<span class="when">{ago(c.at)}</span>{/if}
        </div>
        {#if c.id === DRAFT}
          <textarea use:focusNow use:grow={draft} bind:value={draft} rows="1" placeholder="Write a comment…"
            onkeydown={(e) => { if (e.key === 'Escape') oncancel(); else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); send(); } }}></textarea>
          <div class="acts">
            <button class="primary" disabled={!draft.trim()} onclick={send}>Comment</button>
            <button onclick={oncancel}>Cancel</button>
          </div>
        {:else}
          {#if lost.includes(c.id)}<p class="lost">The commented text was removed{c.quote ? `: “${c.quote}”` : ''}</p>{/if}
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
          {#if on}
            <textarea use:grow={reply} bind:value={reply} rows="1" placeholder="Reply…"
              onkeydown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); sendReply(c.id); } }}></textarea>
            <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
            <div class="acts" onclick={(e) => e.stopPropagation()}>
              {#if reply.trim()}
                <button class="primary" onclick={() => sendReply(c.id)}>Reply</button>
              {:else}
                <button class="primary" onclick={() => onresolve(c.id, true)}>✓ Resolve</button>
              {/if}
              {#if c.authorId === me || isOwner}
                <button class="danger" onclick={() => ondelete(c.id)}>Delete</button>
              {/if}
            </div>
          {/if}
        {/if}
      </div>
    {/if}
  {/each}
</aside>

<style>
  .margin { position: relative; flex: none; width: 260px; overflow: hidden; border-left: 1px solid var(--divider); background: var(--cds-layer-01); }
  .margin.overlay { position: absolute; inset: 0; width: auto; border: 0; background: none; pointer-events: none; }
  .overlay .card { pointer-events: auto; left: auto; right: 16px; box-shadow: 0 4px 16px #0005; }
  .card {
    position: absolute; left: 20px; width: 220px; padding: 10px 12px; border-radius: 6px; cursor: pointer;
    background: var(--cds-layer-02, var(--cds-background)); border: 1px solid var(--divider); box-shadow: 0 1px 3px #0003;
    transition: top 120ms ease;
  }
  .card.sel { border-color: var(--cds-border-strong-01, var(--cds-text-secondary)); box-shadow: 0 2px 10px #0005; }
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
  .acts button { font: inherit; font-size: 12px; padding: 4px 10px; border-radius: 4px; cursor: pointer; color: var(--cds-text-primary); background: none; border: 1px solid var(--divider); }
  .acts button:hover { background: var(--cds-layer-hover-01, transparent); }
  .acts .primary:hover { background: var(--cds-button-primary-hover, #0353e9); }
  .acts .primary { color: #fff; background: var(--cds-button-primary, #0f62fe); border-color: transparent; }
  .acts .primary:disabled { opacity: 0.5; cursor: default; }
  .acts .danger { color: #fff; background: #da1e28; border-color: transparent; }
  .acts .danger:hover { background: #ba1b23; }
  @media (prefers-reduced-motion: reduce) { .card { transition: none; } }
</style>
