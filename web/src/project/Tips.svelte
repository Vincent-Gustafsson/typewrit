<script lang="ts" module>
  export type Tip = { target: () => Element | null | undefined; title: string; text: string };
</script>

<script lang="ts">
  // A few one-time tips: a card next to the element it explains, with a ring around that element.
  // Steps whose element isn't on the page are left out.
  import { onDestroy, onMount, tick } from 'svelte';
  import { Button } from 'carbon-components-svelte';

  export let tips: Tip[];
  export let ondone: (skippedAt: number | null) => void;

  const CARD = 320;
  const GAP = 12;

  let steps: Tip[] = [];
  let index = 0;
  let ring = { top: 0, left: 0, width: 0, height: 0 };
  let card = { top: 0, left: 0 };
  let cardEl: HTMLElement;
  let nextButton: HTMLButtonElement | HTMLAnchorElement | null = null;

  $: step = steps[index];

  function place() {
    const el = step?.target();
    if (!el || !cardEl) return;
    const r = el.getBoundingClientRect();
    ring = { top: r.top - 2, left: r.left - 2, width: r.width + 4, height: r.height + 4 };
    const h = cardEl.offsetHeight;
    const w = innerWidth;
    const clampTop = (t: number) => Math.max(GAP, Math.min(t, innerHeight - h - GAP));
    const clampLeft = (l: number) => Math.max(GAP, Math.min(l, w - CARD - GAP));
    if (r.height < 120) card = { left: clampLeft(r.left), top: clampTop(r.bottom + GAP) };
    else if (r.right + GAP + CARD <= w - GAP && r.width < w / 2) card = { left: r.right + GAP, top: clampTop(r.top + 8) };
    else if (r.left - GAP - CARD >= GAP && r.width < w / 2) card = { left: r.left - GAP - CARD, top: clampTop(r.top + 8) };
    else card = { left: clampLeft(r.left + 24), top: clampTop(r.top + 64) };
  }

  let frame = 0;
  function follow() {
    place();
    frame = requestAnimationFrame(follow);
  }

  onMount(async () => {
    steps = tips.filter((t) => t.target());
    if (!steps.length) return ondone(null);
    await tick();
    follow();
    nextButton?.focus();
  });
  onDestroy(() => cancelAnimationFrame(frame));

  async function next() {
    if (index === steps.length - 1) return ondone(null);
    index++;
    await tick();
    nextButton?.focus();
  }

  function keydown(e: KeyboardEvent) {
    if (e.key === 'Escape') ondone(index + 1);
  }
</script>

<svelte:window on:keydown={keydown} />

{#if step}
  <div class="ring" style:top="{ring.top}px" style:left="{ring.left}px" style:width="{ring.width}px" style:height="{ring.height}px"></div>
  <div class="card" role="dialog" aria-labelledby="tip-title" bind:this={cardEl} style:top="{card.top}px" style:left="{card.left}px">
    <p class="count">Tip {index + 1} of {steps.length}</p>
    <h2 id="tip-title">{step.title}</h2>
    <p class="text">{step.text}</p>
    <div class="actions">
      {#if index < steps.length - 1}
        <Button kind="ghost" size="small" on:click={() => ondone(index + 1)}>Skip</Button>
      {/if}
      <Button size="small" bind:ref={nextButton} on:click={next}>{index < steps.length - 1 ? 'Next' : 'Start writing'}</Button>
    </div>
  </div>
{/if}

<style>
  .ring {
    position: fixed; z-index: 8000; pointer-events: none;
    outline: 2px solid var(--cds-focus); outline-offset: -2px;
    transition: top 0.2s, left 0.2s, width 0.2s, height 0.2s;
  }
  .card {
    position: fixed; z-index: 8001; width: 320px; padding: 16px 16px 12px;
    background: var(--cds-layer-02, var(--cds-layer-01)); box-shadow: var(--surface-shadow);
    border-top: 3px solid transparent;
    border-image: linear-gradient(90deg, var(--brand-gradient)) 1;
    transition: top 0.2s, left 0.2s;
  }
  .count { font-size: 12px; color: var(--cds-text-secondary); margin-bottom: 4px; }
  h2 { font-size: 16px; font-weight: 600; line-height: 1.375; margin-bottom: 8px; }
  .text { font-size: 14px; line-height: 1.43; color: var(--cds-text-primary); }
  .actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 16px; }
  @media (prefers-reduced-motion: reduce) { .ring, .card { transition: none; } }
</style>
