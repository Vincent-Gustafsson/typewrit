<script lang="ts">
  // The resolved threads of the whole project, in a small panel under the editor's top bar: read them, bring one back
  import { ago, type CommentItem } from '../lib/comments';
  import { hexOf, initialsOf } from '../lib/people';
  import { Button } from 'carbon-components-svelte';

  let { items, dark, me, isOwner, current, onreopen, ondelete, onclose }: {
    items: CommentItem[]; dark: boolean; me: string; isOwner: boolean; current: string;
    onreopen: (id: string) => void; ondelete: (id: string) => void; onclose: () => void;
  } = $props();

  const sorted = $derived([...items].sort((a, b) => b.at - a.at));
</script>

<svelte:window
  onkeydown={(e) => e.key === 'Escape' && onclose()}
  onpointerdown={(e) => !(e.target as Element).closest?.('.resolved-pop, .cbar-toggle') && onclose()} />

<div class="resolved-pop" role="dialog" aria-label="Resolved comments">
  <div class="head">Resolved comments · {items.length}</div>
  <div class="list">
    {#each sorted as c (c.id)}
      <div class="item">
        {#if c.quote}<p class="quote" title={c.quote}>“{c.quote}”</p>{/if}
        {#if c.file !== current}<p class="file">{c.file}</p>{/if}
        {#each [c, ...c.replies] as m, i (i)}
          <div class="msg">
            <div class="who">
              <span class="av" style:background={hexOf(m.authorId, dark)}>{initialsOf(m.authorName)}</span>
              <b>{m.authorName}</b><span class="when">{ago(m.at)}</span>
            </div>
            <p class="text">{m.text}</p>
          </div>
        {/each}
        <div class="acts">
          <Button size="small" kind="ghost" on:click={() => onreopen(c.id)}>Reopen</Button>
          {#if c.authorId === me || isOwner}<Button size="small" kind="danger-ghost" on:click={() => ondelete(c.id)}>Delete</Button>{/if}
        </div>
      </div>
    {/each}
  </div>
</div>

<style>
  .resolved-pop {
    position: absolute; top: 52px; right: 8px; z-index: 20; width: 320px; max-height: min(480px, calc(100% - 64px)); display: flex; flex-direction: column;
    background: var(--cds-layer-02, var(--cds-background)); border: 1px solid var(--divider); border-radius: 6px; box-shadow: 0 6px 20px #0005;
  }
  .head { flex: none; padding: 10px 14px; font-size: 13px; font-weight: 600; border-bottom: 1px solid var(--divider); color: var(--cds-text-primary); }
  .list { overflow: auto; }
  .item { padding: 12px 14px; border-bottom: 1px solid var(--divider); }
  .item:last-child { border-bottom: 0; }
  .quote { margin: 0 0 8px; padding-left: 8px; border-left: 2px solid #4589ff; font-size: 12px; color: var(--cds-text-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .file { margin: -4px 0 8px; font-size: 11px; color: var(--cds-text-helper); }
  .msg + .msg { margin-top: 10px; padding-top: 8px; border-top: 1px solid color-mix(in srgb, var(--cds-text-primary) 22%, transparent); }
  .who { display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--cds-text-secondary); }
  .who b { color: var(--cds-text-primary); font-weight: 600; }
  .when { margin-left: auto; }
  .av { width: 22px; height: 22px; flex: none; border-radius: 50%; display: grid; place-items: center; font-size: 11px; font-weight: 600; color: #fff; }
  .text { margin: 6px 0 0; font-size: 13px; line-height: 1.4; white-space: pre-wrap; overflow-wrap: anywhere; color: var(--cds-text-primary); }
  .acts { display: flex; gap: 8px; margin-top: 10px; }
  /* Carbon's buttons keep room for an icon on the right: not needed here */
  .acts :global(.bx--btn) { min-width: 0; max-width: none; min-height: 0; height: 24px; padding: 0 8px; font-size: 12px; }
</style>
