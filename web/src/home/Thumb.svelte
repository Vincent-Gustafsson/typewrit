<script lang="ts">
  // The project's thumbnail: the same image for everyone in it. Markdown has no page, so its card shows the start of the text.
  // src: an image to show as is (a template in the library); otherwise the project's own thumbnail
  let { id = '', thumbAt = null, excerpt = null, src = '' }: { id?: string; thumbAt?: string | null; excerpt?: string | null; src?: string } = $props();
  let loaded = $state(false);
  let html = $state('');
  let width = $state(188);

  // Markdown is rendered by the same code as the preview, loaded only when a card needs it
  $effect(() => {
    if (src || thumbAt || !excerpt) return;
    const text = excerpt;
    import('../lib/markdown').then(({ renderMarkdown, isExternal }) => {
      html = renderMarkdown(text, {
        image: (src) => {
          const blob = src.match(/^blob:([0-9a-f]{64})$/)?.[1];
          if (blob) return id ? `/api/projects/${id}/blobs/${blob}` : '';
          return isExternal(src) ? src : '';
        },
      });
    });
  });
</script>

<div class="thumb" aria-hidden="true" bind:clientWidth={width}>
  {#if src || thumbAt}
    <img src={src || `/api/projects/${id}/thumbnail?v=${Date.parse(thumbAt!)}`} alt="" loading="lazy" class:loaded onload={() => (loaded = true)} />
  {:else if html}
    <div class="text" style:transform="scale({width / 520})">{@html html}</div>
    <div class="fade"></div>
  {/if}
</div>

<style>
  .thumb { position: relative; aspect-ratio: 0.78; overflow: hidden; background: #fff; }
  img { display: block; width: 100%; height: 100%; object-fit: cover; object-position: top; opacity: 0; transition: opacity .35s ease-out; }
  img.loaded { opacity: 1; }

  /* The preview's own page (see MarkdownView), laid out at a fixed width and scaled down to the card; always on white paper */
  .text { position: absolute; top: 0; left: 0; width: 520px; padding: 32px 40px 0; box-sizing: border-box; transform-origin: 0 0; color: #161616;
    font: 400 16px/1.65 'IBM Plex Sans', sans-serif; overflow-wrap: break-word; }
  .text :global(*) { max-width: none; letter-spacing: 0; }
  .text :global(> *:first-child) { margin-top: 0; }
  .text :global(p), .text :global(ul), .text :global(ol), .text :global(blockquote), .text :global(pre), .text :global(table), .text :global(hr) { margin: 0 0 16px; font: inherit; }
  .text :global(h1), .text :global(h2), .text :global(h3), .text :global(h4), .text :global(h5), .text :global(h6) { margin: 32px 0 12px; font-weight: 600; line-height: 1.25; }
  .text :global(h1) { font-size: 32px; font-weight: 400; }
  .text :global(h2) { font-size: 24px; font-weight: 400; padding-bottom: 6px; border-bottom: 1px solid #e0e0e0; }
  .text :global(h3) { font-size: 20px; }
  .text :global(h4) { font-size: 16px; }
  .text :global(h5), .text :global(h6) { font-size: 14px; }
  .text :global(strong) { font-weight: 600; }
  .text :global(em) { font-style: italic; }
  .text :global(a) { color: #0f62fe; text-decoration: underline; }
  .text :global(ul), .text :global(ol) { padding-left: 28px; }
  .text :global(ul) { list-style: disc; }
  .text :global(ol) { list-style: decimal; }
  .text :global(li) { font: inherit; }
  .text :global(li + li) { margin-top: 4px; }
  .text :global(.task-list-container) { list-style: none; padding-left: 4px; }
  .text :global(blockquote) { padding: 0 16px; border-left: 3px solid #8d8d8d; color: #525252; }
  .text :global(code) { font-family: 'IBM Plex Mono', monospace; font-size: 0.875em; padding: 2px 4px; background: #e8e8e8; }
  .text :global(pre) { padding: 12px 16px; background: #e8e8e8; overflow: hidden; line-height: 1.5; }
  .text :global(pre code) { padding: 0; background: none; font-size: 13px; }
  .text :global(table) { border-collapse: collapse; display: block; overflow: hidden; }
  .text :global(th), .text :global(td) { padding: 6px 12px; border: 1px solid #e0e0e0; text-align: left; font: inherit; }
  .text :global(th) { font-weight: 600; background: #e8e8e8; }
  .text :global(hr) { height: 1px; border: 0; background: #e0e0e0; }
  .text :global(img) { display: block; max-width: 100%; height: auto; margin-bottom: 16px; }
  .text :global(img[src=""]) { display: none; }
  .text :global(.footnotes) { display: none; }
  .fade { position: absolute; inset: auto 0 0; height: 30%; background: linear-gradient(transparent, #fff); }
  @media (prefers-reduced-motion: reduce) { img { transition: none; } }
</style>
