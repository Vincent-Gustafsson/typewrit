<script lang="ts" module>
  let mounted = 0;
  let since = 0;
  let ended = 0;
</script>

<script lang="ts">
  import { onMount } from 'svelte';
  import { fade } from 'svelte/transition';
  import LogoGlyph from '../lib/LogoGlyph.svelte';

  let { name = '', text, note = '', handoff = false }: { name?: string; text: string; note?: string; handoff?: boolean } = $props();
  // A screen that takes over from another one carries on its fade-in instead of starting again
  const chained = mounted > 0 || performance.now() - ended < 150;
  const elapsed = chained ? Math.round(performance.now() - since) : 0;
  onMount(() => {
    mounted++;
    return () => {
      mounted--;
      ended = performance.now();
    };
  });
  if (!chained) since = performance.now();
</script>

<div class="loading" style:animation-delay="{-elapsed}ms" role="status" aria-live="polite" out:fade={{ duration: handoff ? 0 : 250 }}>
  <div class="center">
    <span class="logo big pulse" aria-hidden="true"><LogoGlyph /></span>
    <p class="name">{name || ' '}</p>
    <div class="bar" aria-hidden="true"><span></span></div>
    <p class="text">{text}</p>
    <p class="note">{note || ' '}</p>
  </div>
</div>

<style>
  .loading {
    position: fixed; inset: 0; z-index: 9100; display: flex; align-items: center; justify-content: center;
    background: var(--cds-background); color: var(--cds-text-primary);
  }
  .loading { animation: enter 250ms ease-out backwards; }
  @keyframes enter { from { opacity: 0; } }
  .center { display: flex; flex-direction: column; align-items: center; width: min(360px, calc(100% - 48px)); text-align: center; }
  .pulse { animation: pulse 1.6s ease-in-out infinite; }
  .name { margin-top: 24px; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 20px; font-weight: 300; }
  .bar { position: relative; width: 160px; height: 2px; margin-top: 20px; overflow: hidden; background: var(--cds-border-subtle-01); }
  .bar span { position: absolute; top: 0; bottom: 0; width: 40%; background: var(--brand-gradient); animation: slide 1.3s ease-in-out infinite; }
  .text { margin-top: 16px; font-size: 14px; color: var(--cds-text-secondary); }
  .note { margin-top: 4px; font-size: 12px; color: var(--cds-text-helper); }
  @keyframes pulse { 50% { transform: scale(0.92); opacity: 0.75; } }
  @keyframes slide { from { left: -40%; } to { left: 100%; } }
  @media (prefers-reduced-motion: reduce) {
    .pulse, .bar span, .loading { animation: none; }
    .bar span { left: 0; width: 100%; opacity: 0.5; }
  }
</style>
