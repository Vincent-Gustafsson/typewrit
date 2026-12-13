<script lang="ts">
  import { onDestroy } from 'svelte';
  import { InlineLoading, Link } from 'carbon-components-svelte';
  import PdfView from './PdfView.svelte';
  import { apiBytes } from '../lib/api';

  export let projectId: string;
  export let path: string;
  export let blob: string;
  export let size: number;

  const types: Record<string, string> = {
    png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', pdf: 'application/pdf',
  };
  $: ext = path.split('.').pop()?.toLowerCase() ?? '';
  $: type = types[ext] ?? 'application/octet-stream';
  $: name = path.split('/').pop();

  let bytes: Uint8Array | undefined;
  let loaded = false;
  let url = '';
  let failed = false;
  $: load(blob);
  async function load(b: string) {
    loaded = false;
    failed = false;
    const data = await apiBytes(`/projects/${projectId}/blobs/${b}`).catch(() => undefined);
    if (b !== blob) return;
    if (!data) return void (failed = true);
    if (url) URL.revokeObjectURL(url);
    url = URL.createObjectURL(new Blob([data as BlobPart], { type }));
    bytes = data;
    loaded = true;
  }
  onDestroy(() => url && URL.revokeObjectURL(url));

  const kb = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);
</script>

<div class="preview">
  {#if failed}
    <p class="meta">Couldn't load {name}.</p>
  {:else if !loaded}
    <div class="center"><InlineLoading description="Loading…" /></div>
  {:else if ext === 'pdf'}
    <PdfView data={bytes} />
  {:else if type.startsWith('image/')}
    <div class="center"><img src={url} alt={name} /></div>
  {:else}
    <div class="center">
      <p class="meta">{name} · {kb(size)}</p>
      <Link href={url} download={name}>Download</Link>
    </div>
  {/if}
</div>

<style>
  .preview { position: absolute; inset: 0; background: var(--cds-layer-accent-01); }
  .center { height: 100%; overflow: auto; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; padding: 24px; }
  /* On white in every theme, like a page */
  img { max-width: 100%; max-height: 100%; object-fit: contain; background: #fff; box-shadow: 0 1px 2px rgba(0, 0, 0, .18), 0 2px 8px rgba(0, 0, 0, .1); }
  .meta { font-size: 14px; color: var(--cds-text-secondary); }
</style>
