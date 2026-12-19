<script lang="ts">
  // The open file's headings under the file tree: click one to jump to it, the section the cursor is in is marked
  import { onDestroy } from 'svelte';
  import ChevronDown from 'carbon-icons-svelte/lib/ChevronDown.svelte';
  import * as Y from 'yjs';
  import { outlineOf, currentHeading, type Heading } from '../lib/outline';

  let { text, language, line, onjump }: { text?: Y.Text; language: string; line: number; onjump: (line: number) => void } = $props();

  let open = $state(localStorage.getItem('typewrit-outline') !== '0');
  const toggle = () => localStorage.setItem('typewrit-outline', (open = !open) ? '1' : '0');

  let headings = $state.raw<Heading[]>([]);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const scan = () => (headings = text ? outlineOf(language, text.toString()) : []);
  $effect(() => {
    scan();
    const t = text;
    const watch = () => { clearTimeout(timer); timer = setTimeout(scan, 250); };
    t?.observe(watch);
    return () => t?.unobserve(watch);
  });
  onDestroy(() => clearTimeout(timer));

  const here = $derived(currentHeading(headings, line));
  let list: HTMLElement | undefined = $state();
  // Keep the marked heading in view as the cursor moves
  $effect(() => {
    if (here >= 0) list?.children[here]?.scrollIntoView({ block: 'nearest' });
  });
</script>

{#if language === 'latex' || language === 'typst' || language === 'markdown'}
  <section class="outline" class:open>
    <button class="bar" onclick={toggle} aria-expanded={open}>
      <span class="label">Outline</span>
      <ChevronDown size={16} class="chev" />
    </button>
    {#if open}
      <div class="list" bind:this={list}>
        {#each headings as h, i (i)}
          <button class="item" class:here={i === here} style:padding-left="{16 + h.level * 12}px" title={h.title} onclick={() => onjump(h.line)}>{h.title}</button>
        {:else}
          <p class="none">No headings yet</p>
        {/each}
      </div>
    {/if}
  </section>
{/if}

<style>
  .outline { flex: none; display: flex; flex-direction: column; max-height: 45%; border-top: 1px solid var(--divider); background: var(--cds-background); }
  .bar {
    flex: none; display: flex; align-items: center; justify-content: space-between; height: 40px; padding: 0 12px 0 16px;
    background: none; border: 0; cursor: pointer; font: inherit; font-size: 14px; color: var(--cds-text-secondary);
  }
  .bar:hover { color: var(--cds-text-primary); }
  .bar :global(.chev) { transition: transform 110ms; transform: rotate(180deg); }
  .open .bar :global(.chev) { transform: none; }
  .list { overflow: auto; padding-bottom: 8px; }
  .item {
    display: block; width: 100%; padding: 4px 12px 4px 16px; border: 0; background: none; text-align: left; cursor: pointer;
    font: inherit; font-size: 13px; line-height: 1.4; color: var(--cds-text-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  }
  .item:hover { color: var(--cds-text-primary); background: var(--cds-layer-hover-01, transparent); }
  .item.here { color: var(--cds-text-primary); box-shadow: inset 2px 0 var(--cds-focus); }
  .none { padding: 4px 16px 8px; font-size: 13px; color: var(--cds-text-helper); }
  @media (prefers-reduced-motion: reduce) { .bar :global(.chev) { transition: none; } }
</style>
