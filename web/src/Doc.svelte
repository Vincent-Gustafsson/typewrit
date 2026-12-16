<script lang="ts">
  import type { Snippet } from 'svelte';
  import { legal } from './lib/legal';

  let { title, path, description, updated = true, children }: { title: string; path: string; description: string; updated?: boolean; children: Snippet } = $props();
  const full = $derived(`${title} · typewrit`);
</script>

<svelte:head>
  <title>{full}</title>
  <meta name="description" content={description} />
  <link rel="canonical" href="https://typewrit.app{path}" />
  <meta property="og:url" content="https://typewrit.app{path}" />
  <meta property="og:title" content={full} />
  <meta property="og:description" content={description} />
  <meta name="twitter:title" content={full} />
  <meta name="twitter:description" content={description} />
</svelte:head>

<article class="doc">
  <h1>{title}</h1>
  {#if updated}<p class="updated">Last updated {legal.updated}</p>{/if}
  {@render children()}
  <p class="back"><a href="/">Back to typewrit</a></p>
</article>

<style>
  .doc { max-width: 720px; margin: 0 auto; padding: 64px 24px 96px; color: var(--cds-text-primary); }
  h1 { font-size: 40px; font-weight: 300; line-height: 48px; }
  .updated { margin-top: 8px; font-size: 14px; color: var(--cds-text-secondary); }
  .doc :global(h2) { scroll-margin-top: 72px; margin-top: 48px; font-size: 20px; font-weight: 600; line-height: 28px; }
  .doc :global(p), .doc :global(li) { margin-top: 12px; font-size: 16px; line-height: 1.6; }
  .doc :global(ul) { margin-top: 4px; padding-left: 20px; list-style: disc; }
  .doc :global(li) { margin-top: 6px; }
  .doc :global(.lead) { margin-top: 24px; font-size: 18px; color: var(--cds-text-secondary); }
  .doc :global(a) { color: var(--cds-link-primary); }
  .doc :global(table) { width: 100%; margin-top: 16px; border-collapse: collapse; font-size: 14px; line-height: 1.5; }
  .doc :global(th), .doc :global(td) { padding: 10px 12px 10px 0; text-align: left; vertical-align: top; border-bottom: 1px solid var(--cds-border-subtle-01); }
  .doc :global(th) { font-weight: 600; }
  .doc :global(code) { font-family: 'IBM Plex Mono', monospace; font-size: 0.9em; }
  .back { margin-top: 56px; }
</style>
