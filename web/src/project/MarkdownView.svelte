<script lang="ts">
  // The Markdown preview: the file as a small web page. It follows the editor's scroll (by source line);
  // a click on a block puts the editor's cursor there. Uploaded images come from the project (fetched with
  // the token, shown as blob URLs); URL images load directly.
  import * as monaco from 'monaco-editor';
  import * as Y from 'yjs';
  import { renderMarkdown, resolvePath, isExternal } from '../lib/markdown';
  import { apiBytes } from '../lib/api';

  let { source, path, files, projectId, top, onjump, onopen }: {
    source: string; path: string; files: Y.Map<unknown>; projectId: string;
    top: number; // the editor's first visible line, with a fraction
    onjump: (line: number) => void;
    onopen: (path: string) => void;
  } = $props();

  let scroller: HTMLDivElement;
  let page: HTMLDivElement;

  const urls = new Map<string, string>(); // blob -> object URL
  let fetched = $state(0); // bumped when an image arrives, so the page renders again
  function image(src: string) {
    if (!src || isExternal(src)) return src;
    const entry = files.get(resolvePath(path, src));
    if (!entry || entry instanceof Y.Text) return src;
    const { blob } = entry as { blob: string };
    if (!urls.has(blob)) {
      urls.set(blob, '');
      apiBytes(`/projects/${projectId}/blobs/${blob}`)
        .then((b) => { urls.set(blob, URL.createObjectURL(new Blob([b as BlobPart]))); fetched++; })
        .catch(() => {});
    }
    return urls.get(blob) || '';
  }
  $effect(() => () => { for (const u of urls.values()) if (u) URL.revokeObjectURL(u); });

  let html = $derived((void fetched, renderMarkdown(source, { image })));

  // Code blocks coloured by Monaco, by the language after the ```
  const colored = new Map<string, string>();
  function languageId(name: string) {
    const n = name.toLowerCase();
    return monaco.languages.getLanguages().find((l) => l.id === n || l.aliases?.some((a) => a.toLowerCase() === n) || l.extensions?.includes(`.${n}`))?.id;
  }
  $effect(() => {
    void html;
    for (const code of page.querySelectorAll<HTMLElement>('pre > code[class*="language-"]')) {
      const id = languageId(code.className.match(/language-(\S+)/)?.[1] ?? '');
      if (!id) continue;
      const raw = code.textContent ?? '';
      const text = raw.replace(/\n$/, '');
      const key = `${id}\n${text}`;
      const done = colored.get(key);
      if (done) code.innerHTML = done;
      else monaco.editor.colorize(text, id, {}).then((h) => {
        colored.set(key, h);
        if (code.isConnected && code.textContent === raw) code.innerHTML = h;
      });
    }
  });

  // Follow the editor: the block at its top line goes to the top, in between blocks proportionally.
  // Again whenever the page changes height (images arriving, math), or it drifts.
  function follow() {
    const origin = page.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
    const at = [...page.querySelectorAll<HTMLElement>('[data-line]')].map((b) => ({ line: +b.dataset.line!, y: b.getBoundingClientRect().top }));
    if (top <= 1 || !at.length) return void (scroller.scrollTop = 0);
    let i = 0;
    at.forEach((b, j) => { if (b.line <= top) i = j; });
    const a = at[i];
    const b = at.slice(i + 1).find((b) => b.line > a.line);
    const f = b ? Math.min(1, (top - a.line) / (b.line - a.line)) : 0;
    const y = a.y + ((b?.y ?? a.y) - a.y) * f - page.getBoundingClientRect().top;
    scroller.scrollTop = origin + y - 16;
  }
  $effect(() => {
    void html;
    void top;
    follow();
  });
  $effect(() => {
    const resized = new ResizeObserver(() => follow());
    resized.observe(page);
    return () => resized.disconnect();
  });

  function click(e: MouseEvent) {
    const target = e.target as HTMLElement;
    const link = target.closest('a');
    if (link) {
      const href = link.getAttribute('href') ?? '';
      if (href.startsWith('#') || isExternal(href)) return;
      e.preventDefault(); // a link to another file of the project
      const to = resolvePath(path, href);
      if (files.has(to)) onopen(to);
      return;
    }
    if (target.closest('input') || getSelection()?.toString()) return;
    const block = target.closest<HTMLElement>('[data-line]');
    if (block) onjump(+block.dataset.line!);
  }
</script>

<div class="viewer" bind:this={scroller}>
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div class="md" bind:this={page} onclick={click}>{@html html}</div>
</div>

<style>
  .viewer { position: absolute; inset: 0; overflow: auto; background: var(--cds-layer-01); }
  /* Carbon resets plain HTML: the page's own typography */
  .md {
    max-width: 760px; margin: 0 auto; padding: 32px 40px 96px;
    font-size: 16px; line-height: 1.65; color: var(--cds-text-primary); overflow-wrap: break-word;
  }
  .md :global(> *:first-child) { margin-top: 0; }
  .md :global(p), .md :global(ul), .md :global(ol), .md :global(blockquote), .md :global(pre),
  .md :global(table), .md :global(hr), .md :global(.katex-display) { margin: 0 0 16px; }
  .md :global(h1), .md :global(h2), .md :global(h3), .md :global(h4), .md :global(h5), .md :global(h6) {
    margin: 32px 0 12px; font-weight: 600; line-height: 1.25;
  }
  .md :global(h1) { font-size: 32px; font-weight: 400; }
  .md :global(h2) { font-size: 24px; font-weight: 400; padding-bottom: 6px; border-bottom: 1px solid var(--divider); }
  .md :global(h3) { font-size: 20px; }
  .md :global(h4) { font-size: 16px; }
  .md :global(h5), .md :global(h6) { font-size: 14px; }
  .md :global(strong) { font-weight: 600; }
  .md :global(em) { font-style: italic; }
  .md :global(a) { color: var(--cds-link-primary); text-decoration: underline; }
  .md :global(ul), .md :global(ol) { padding-left: 28px; }
  .md :global(ul) { list-style: disc; }
  .md :global(ol) { list-style: decimal; }
  .md :global(li > ul), .md :global(li > ol) { margin: 4px 0 0; }
  .md :global(li + li) { margin-top: 4px; }
  .md :global(.task-list-container) { list-style: none; padding-left: 4px; }
  .md :global(.task-list-item input) { margin: 0 8px 0 0; vertical-align: -1px; accent-color: var(--cds-interactive); }
  .md :global(blockquote) { padding: 0 16px; border-left: 3px solid var(--cds-border-strong-01); color: var(--cds-text-secondary); }
  .md :global(code) {
    font-family: 'IBM Plex Mono', ui-monospace, monospace; font-size: 0.875em;
    padding: 2px 4px; background: var(--cds-layer-02); border-radius: 2px;
  }
  .md :global(pre) { padding: 12px 16px; background: var(--cds-layer-02); overflow: auto; line-height: 1.5; }
  .md :global(pre code) { padding: 0; background: none; font-size: 13px; }
  .md :global(table) { border-collapse: collapse; display: block; overflow: auto; }
  .md :global(th), .md :global(td) { padding: 6px 12px; border: 1px solid var(--cds-border-subtle-01); text-align: left; }
  .md :global(th) { font-weight: 600; background: var(--cds-layer-02); }
  .md :global(hr) { height: 1px; border: 0; background: var(--divider); }
  .md :global(img) { max-width: 100%; }
  .md :global(.footnotes) { font-size: 14px; color: var(--cds-text-secondary); }
  .md :global(.footnotes-sep) { margin-top: 32px; }
  .md :global(sup) { vertical-align: super; font-size: 0.75em; }
  .md :global([data-line]) { cursor: text; }
</style>
