<script lang="ts">
  // The symbol palette under the editor: categories, a search over names and commands, a grid of glyphs.
  // A click inserts the symbol as the open file's kind writes it (lib/kits.ts).
  import { ContentSwitcher, Switch, Search, Button, Select, SelectItem } from 'carbon-components-svelte';
  import Close from 'carbon-icons-svelte/lib/Close.svelte';
  import { symbols, categories, type Sym } from '../lib/symbols';
  import type { Kit } from '../lib/kits';

  export let kit: Kit;
  export let onpick: (s: Sym) => void;
  export let onclose: () => void;

  let selectedIndex = 0;
  let width = 0;
  let query = '';
  let shown: Sym | undefined;

  $: q = query.trim().toLowerCase();
  $: list = q
    ? symbols.filter((s) => s.name.toLowerCase().includes(q) || kit.symbolText(s).toLowerCase().includes(q))
    : symbols.filter((s) => s.category === categories[selectedIndex]);
  $: if (shown && !list.includes(shown)) shown = undefined;
</script>

<div class="palette" bind:clientWidth={width}>
  <div class="top">
    <div class="switcher" class:searching={!!q}>
      {#if width >= 600}
        <ContentSwitcher size="sm" bind:selectedIndex>
          {#each categories as c}<Switch text={c} />{/each}
        </ContentSwitcher>
      {:else}
        <Select size="sm" inline hideLabel labelText="Category" selected={String(selectedIndex)}
          on:change={(e) => (selectedIndex = Number((e.target as HTMLSelectElement).value))}>
          {#each categories as c, i}<SelectItem value={String(i)} text={c} />{/each}
        </Select>
      {/if}
    </div>
    <div class="search"><Search size="sm" placeholder="Search symbols" bind:value={query} /></div>
  </div>

  <div class="grid" role="listbox" aria-label="Symbols">
    {#each list as s (s.latex + s.glyph)}
      <button class="sym" aria-label="{s.name} ({kit.symbolText(s)})" on:click={() => onpick(s)}
        on:mouseenter={() => (shown = s)} on:focus={() => (shown = s)}>{s.glyph}</button>
    {:else}
      <p class="none">No symbol matches "{query}"</p>
    {/each}
  </div>

  <div class="info">
    {#if shown}
      <span class="glyph">{shown.glyph}</span>
      <code>{kit.symbolText(shown)}</code>
      <span>{shown.name}</span>
      {#if shown.pkg && kit.symbol(shown).pkg}<span class="pkg">needs <code>{shown.pkg}</code> (added for you)</span>{/if}
    {:else}
      <span class="hint">Click a symbol to insert it at the cursor. {kit.mathHint}</span>
    {/if}
    <span class="close">
      <Button kind="ghost" size="small" iconOnly icon={Close} iconDescription="Close symbols" tooltipPosition="left" on:click={onclose} />
    </span>
  </div>
</div>

<style>
  .palette {
    flex: none; height: 232px; display: flex; flex-direction: column;
    background: var(--cds-layer-01); border-top: 1px solid var(--cds-border-subtle);
  }
  .top { display: flex; align-items: center; gap: 8px; padding: 8px 8px 8px 16px; }
  .switcher { flex: none; }
  .switcher :global(.bx--content-switcher) { width: auto; }
  .switcher :global(.bx--content-switcher-btn) { flex: none; width: auto; }
  .switcher.searching { opacity: .5; }
  .search { flex: 1; min-width: 140px; }
  .grid {
    flex: 1; min-height: 0; overflow-y: auto; padding: 0 16px 8px;
    display: grid; grid-template-columns: repeat(auto-fill, 36px); grid-auto-rows: 36px; gap: 2px; align-content: start;
  }
  .sym {
    all: unset; display: grid; place-items: center; cursor: pointer; color: var(--cds-text-primary);
    font: 20px/1 'Cambria Math', 'STIX Two Math', 'Segoe UI Symbol', serif;
  }
  .sym:hover { background: var(--cds-layer-hover-01); }
  .sym:focus-visible { outline: 2px solid var(--cds-focus); outline-offset: -2px; }
  .none { grid-column: 1 / -1; font-size: 12px; color: var(--cds-text-secondary); }
  .info {
    flex: none; display: flex; align-items: center; gap: 12px; height: 32px; padding: 0 0 0 16px;
    border-top: 1px solid var(--cds-border-subtle); font-size: 12px; color: var(--cds-text-secondary); white-space: nowrap; overflow: hidden;
  }
  .glyph { font: 18px/1 'Cambria Math', 'STIX Two Math', 'Segoe UI Symbol', serif; color: var(--cds-text-primary); }
  .info code { font-family: 'IBM Plex Mono', monospace; color: var(--cds-text-primary); }
  .pkg, .hint { color: var(--cds-text-helper); overflow: hidden; text-overflow: ellipsis; }
  .close { margin-left: auto; flex: none; }
</style>
