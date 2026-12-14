<script lang="ts">
  // Ctrl+E: go to file. Name matches first, then the path, then the letters in order ("frp" finds figures/result-plot.png).
  import { tick } from 'svelte';
  import Document from 'carbon-icons-svelte/lib/Document.svelte';
  import ImageIcon from 'carbon-icons-svelte/lib/Image.svelte';

  let { paths, current, mainFile, onopen, onclose }: {
    paths: string[]; current: string; mainFile: string | null; onopen: (path: string) => void; onclose: () => void;
  } = $props();

  let query = $state('');
  let active = $state(0);
  let input: HTMLInputElement;
  let list: HTMLElement;
  const before = document.activeElement as HTMLElement | null;

  type Hit = { path: string; rank: number; at: Set<number> };
  const range = (from: number, n: number) => new Set(Array.from({ length: n }, (_, i) => from + i));

  function match(path: string, q: string): Hit | null {
    const p = path.toLowerCase();
    const nameStart = p.lastIndexOf('/') + 1;
    if (!q) return { path, rank: 0, at: new Set() };
    const inName = p.indexOf(q, nameStart);
    if (inName >= 0) return { path, rank: 0, at: range(inName, q.length) };
    const inPath = p.indexOf(q);
    if (inPath >= 0) return { path, rank: 1, at: range(inPath, q.length) };
    const at = new Set<number>();
    let i = 0;
    for (const c of q) {
      i = p.indexOf(c, i);
      if (i < 0) return null;
      at.add(i++);
    }
    return { path, rank: 2, at };
  }

  const hits = $derived.by(() => {
    const q = query.trim().toLowerCase().replace(/\s+/g, '');
    return paths
      .map((p) => match(p, q))
      .filter((h): h is Hit => !!h)
      .sort((a, b) => a.rank - b.rank || a.path.length - b.path.length || a.path.localeCompare(b.path))
      .slice(0, 50);
  });

  $effect(() => { void query; active = 0; });
  $effect(() => { input.focus(); });

  async function move(by: number) {
    if (!hits.length) return;
    active = (active + by + hits.length) % hits.length;
    await tick();
    list.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }

  function choose(h: Hit | undefined) {
    if (!h) return;
    onclose();
    onopen(h.path);
  }

  function close() {
    onclose();
    before?.focus();
  }

  function keydown(e: KeyboardEvent) {
    if (e.key === 'ArrowDown') move(1);
    else if (e.key === 'ArrowUp') move(-1);
    else if (e.key === 'Enter') choose(hits[active]);
    else if (e.key === 'Escape') close();
    else return;
    e.preventDefault();
    e.stopPropagation();
  }

  const isImage = (p: string) => /\.(png|jpe?g|gif|svg|webp|bmp)$/i.test(p);
  const nameStart = (p: string) => p.lastIndexOf('/') + 1;
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="backdrop" onclick={close}></div>
<div class="quick" role="dialog" aria-label="Go to file">
  <input bind:this={input} bind:value={query} onkeydown={keydown} placeholder="Go to file" spellcheck="false"
    role="combobox" aria-expanded="true" aria-controls="quick-list" aria-activedescendant="quick-{active}" />
  <ul id="quick-list" role="listbox" bind:this={list}>
    {#each hits as h, i (h.path)}
      <!-- svelte-ignore a11y_click_events_have_key_events -->
      <li id="quick-{i}" role="option" aria-selected={i === active} onclick={() => choose(h)} onmousemove={() => (active = i)}>
        {#if isImage(h.path)}<ImageIcon size={16} />{:else}<Document size={16} />{/if}
        <span class="name">
          {#each h.path.slice(nameStart(h.path)) as c, j}{#if h.at.has(nameStart(h.path) + j)}<b>{c}</b>{:else}{c}{/if}{/each}
        </span>
        {#if nameStart(h.path)}
          <span class="dir">
            {#each h.path.slice(0, nameStart(h.path) - 1) as c, j}{#if h.at.has(j)}<b>{c}</b>{:else}{c}{/if}{/each}
          </span>
        {/if}
        {#if h.path === mainFile}<span class="tag">main</span>{/if}
        {#if h.path === current}<span class="tag">open</span>{/if}
      </li>
    {:else}
      <li class="none">No file matches</li>
    {/each}
  </ul>
</div>

<style>
  .backdrop { position: fixed; inset: 0; z-index: 9000; }
  .quick {
    position: fixed; z-index: 9001; top: calc(3rem + 8px); left: 50%; transform: translateX(-50%);
    width: min(560px, calc(100vw - 32px)); background: var(--cds-layer-01); color: var(--cds-text-primary);
    border: 1px solid var(--cds-border-subtle); box-shadow: 0 2px 12px rgba(0, 0, 0, .3);
  }
  input {
    width: 100%; height: 40px; padding: 0 16px; border: none; border-bottom: 1px solid var(--cds-border-strong-01);
    background: var(--cds-field-01); color: var(--cds-text-primary); font: inherit; font-size: 14px; outline: none;
  }
  input:focus { outline: 2px solid var(--cds-focus); outline-offset: -2px; }
  input::placeholder { color: var(--cds-text-placeholder); }
  ul { max-height: 360px; overflow-y: auto; padding: 4px 0; }
  li {
    display: flex; align-items: center; gap: 8px; height: 32px; padding: 0 16px; cursor: pointer;
    font-size: 14px; white-space: nowrap; user-select: none;
  }
  li[aria-selected='true'] { background: var(--cds-layer-selected-01, var(--cds-layer-hover-01)); }
  li :global(svg) { flex: none; fill: var(--cds-icon-secondary, var(--cds-text-secondary)); }
  .name { flex: none; }
  .dir { min-width: 0; overflow: hidden; text-overflow: ellipsis; font-size: 12px; color: var(--cds-text-secondary); }
  b { font-weight: 600; color: var(--cds-link-01, var(--cds-interactive-01)); }
  .tag { margin-left: auto; font-size: 12px; color: var(--cds-text-helper); }
  .tag + .tag { margin-left: 8px; }
  .none { cursor: default; color: var(--cds-text-secondary); }
</style>
