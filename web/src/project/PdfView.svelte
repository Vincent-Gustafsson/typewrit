<script lang="ts">
  import { onMount, flushSync } from "svelte";
  import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
  import { reportError } from "../lib/report";
  import workerUrl from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";

  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

  // data: bytes of the latest good PDF. The zoom controls live in the pane bar: bind zoom and
  // fit, and call zoomBy / actualSize / fitWidth.
  let { data, zoom = $bindable(1), fit = $bindable(true), pages = $bindable(0), onsource }: { data?: Uint8Array; zoom?: number; fit?: boolean; pages?: number; onsource?: (page: number, x: number, y: number) => void } = $props();

  // How it avoids flicker:
  // - Zoom only changes the page boxes' CSS size, so the current bitmaps stretch instantly.
  // - Sharp bitmaps are rendered off-screen once zooming pauses, then swapped in.
  // - A new PDF is rendered off-screen too and swapped in all at once. Scroll position stays.
  // Nothing ever clears a visible canvas.
  // How it stays sharp: a canvas shows exactly one bitmap pixel per screen pixel. Page boxes are
  // sized in whole device pixels, the bitmap is rendered at that size, and each canvas is nudged
  // onto the device pixel grid (centering can land a page on half a pixel). Any mismatch makes
  // the browser resample the whole page, which looks blurry.
  const PT = 96 / 72; // PDF points -> CSS px at 100 %
  const PAD = 24; // space around the pages
  const GAP = 16; // between pages, at 100 %
  const MIN = 0.25;
  const MAX = 5;
  const clamp = (z: number) => Math.min(MAX, Math.max(MIN, z));

  let scroller: HTMLDivElement;
  let sizes = $state<{ w: number; h: number }[]>([]); // page sizes in CSS px at 100 %
  $effect(() => { pages = sizes.length; });
  let doc: pdfjs.PDFDocumentProxy | undefined;
  let failed = $state(false); // the PDF couldn't be read or drawn: say so instead of staying empty
  let loadGen = 0;
  let renderGen = 0;
  let sharpenTimer: ReturnType<typeof setTimeout> | undefined;

  const ratio = () => window.devicePixelRatio || 1;
  const snap = (v: number) => Math.round(v * ratio()) / ratio(); // to whole device pixels

  const fitZoom = (s: { w: number }[]) => clamp((scroller.clientWidth - 2 * PAD) / Math.max(...s.map((p) => p.w)));

  // Renders all pages at zoom z into new canvases. Returns null if superseded or the doc went away.
  async function renderPages(d: pdfjs.PDFDocumentProxy, z: number, current: () => boolean) {
    const r = ratio();
    const out: HTMLCanvasElement[] = [];
    try {
      for (let i = 1; i <= d.numPages; i++) {
        const page = await d.getPage(i);
        const base = page.getViewport({ scale: PT });
        // Cap the bitmap at ~16 MP so deep zooms don't eat memory; CSS stretches the rest
        const s = Math.min(z * r, Math.sqrt(16e6 / (base.width * base.height)));
        const viewport = page.getViewport({ scale: PT * s });
        const canvas = document.createElement("canvas");
        // The same rounding as the page box, so bitmap and box match pixel for pixel
        canvas.width = Math.round(viewport.width);
        canvas.height = Math.round(viewport.height);
        await page.render({ canvas, viewport }).promise;
        if (!current()) return null;
        out.push(canvas);
      }
    } catch (e) {
      if (current()) { reportError(e, "pdf render"); failed = true; } // else: superseded, the doc may be gone
      return null;
    }
    return out;
  }

  // Page boxes are Svelte's; the canvases inside them are ours
  const swap = (canvases: HTMLCanvasElement[]) => {
    const boxes = scroller.querySelectorAll(".page");
    canvases.forEach((c, i) => boxes[i]?.replaceChildren(c));
    align();
  };

  // Moves each canvas by the fraction of a device pixel its box is off the pixel grid
  function align() {
    const r = ratio();
    for (const c of scroller.querySelectorAll<HTMLCanvasElement>(".page canvas")) {
      c.style.transform = "";
      const { left, top } = c.getBoundingClientRect();
      const dx = Math.round(left * r) / r - left;
      const dy = Math.round(top * r) / r - top;
      if (dx || dy) c.style.transform = `translate(${dx}px, ${dy}px)`;
    }
  }

  async function load(bytes: Uint8Array) {
    const g = ++loadGen;
    let d: pdfjs.PDFDocumentProxy;
    try {
      d = await pdfjs.getDocument({ data: bytes.slice() }).promise; // slice: PDF.js may take the buffer
    } catch (e) {
      reportError(e, "pdf load");
      if (g === loadGen) failed = true;
      return;
    }
    const next: { w: number; h: number }[] = [];
    for (let i = 1; i <= d.numPages; i++) {
      const vp = (await d.getPage(i)).getViewport({ scale: PT });
      next.push({ w: vp.width, h: vp.height });
    }
    const z = fit ? fitZoom(next) : zoom;
    const canvases = g === loadGen && (await renderPages(d, z, () => g === loadGen));
    if (!canvases) return d.loadingTask.destroy();
    failed = false;
    renderGen++; // a sharpen of the old document is stale now
    flushSync(() => {
      sizes = next;
      if (fit) zoom = fitZoom(next);
    });
    swap(canvases);
    doc?.loadingTask.destroy();
    doc = d;
    if (zoom !== z) sharpen(); // zoom changed while this was rendering
  }

  function sharpen() {
    clearTimeout(sharpenTimer);
    sharpenTimer = setTimeout(async () => {
      const g = ++renderGen;
      const d = doc;
      if (!d) return;
      const canvases = await renderPages(d, zoom, () => g === renderGen && d === doc);
      if (canvases) swap(canvases);
    }, 150);
  }

  // Zoom around a point in the viewport (default: its centre), keeping that point still
  function setZoom(z: number, ax = scroller.clientWidth / 2, ay = scroller.clientHeight / 2) {
    z = clamp(z);
    if (z === zoom) return;
    const f = z / zoom;
    const x = scroller.scrollLeft + ax;
    const y = scroller.scrollTop + ay;
    flushSync(() => (zoom = z)); // apply the new size now, so the scroll fix lands in the same frame
    scroller.scrollLeft = PAD + (x - PAD) * f - ax;
    scroller.scrollTop = PAD + (y - PAD) * f - ay;
    sharpen();
  }

  export const zoomBy = (f: number) => { fit = false; setZoom(zoom * f); };
  export const actualSize = () => { fit = false; setZoom(1); };
  export const fitWidth = () => { fit = true; if (sizes.length) setZoom(fitZoom(sizes)); };

  // A double click on a page: which page and where on it, in PDF points from its top left
  function clickToSource(e: MouseEvent) {
    const box = (e.target as Element).closest<HTMLElement>(".page");
    if (!box || !onsource) return;
    const i = [...scroller.querySelectorAll(".page")].indexOf(box);
    const r = box.getBoundingClientRect();
    if (i < 0 || !sizes[i] || !r.width) return;
    onsource(i + 1, ((e.clientX - r.left) / r.width) * (sizes[i].w / PT), ((e.clientY - r.top) / r.height) * (sizes[i].h / PT));
  }

  $effect(() => { if (data) load(data); });

  onMount(() => {
    // Ctrl/Cmd + wheel and trackpad pinch (which arrives as ctrl + wheel). Must be non-passive.
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      fit = false;
      const r = scroller.getBoundingClientRect();
      setZoom(zoom * Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
    };
    scroller.addEventListener("wheel", wheel, { passive: false });
    scroller.addEventListener("scrollend", align);
    const resize = new ResizeObserver(() => {
      if (!fit || !sizes.length) return;
      flushSync(() => (zoom = fitZoom(sizes)));
      align();
      sharpen();
    });
    resize.observe(scroller);
    return () => {
      scroller.removeEventListener("wheel", wheel);
      scroller.removeEventListener("scrollend", align);
      resize.disconnect();
      clearTimeout(sharpenTimer);
      doc?.loadingTask.destroy();
    };
  });
</script>

<div class="viewer">
  {#if failed && !sizes.length}
    <p class="failed">Couldn't show the preview in this browser. Download PDF still works, and updating your browser may fix it.</p>
  {/if}
  <div class="scroller" bind:this={scroller}>
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="pages" style="padding: {PAD}px; gap: {snap(GAP * zoom)}px" ondblclick={onsource && clickToSource}>
      {#each sizes as p, i}
        <div class="page" style="width: {snap(p.w * zoom)}px; height: {snap(p.h * zoom)}px"></div>
      {/each}
    </div>
  </div>
</div>

<style>
  .viewer { position: absolute; inset: 0; background: var(--pdf-bg); }
  .scroller { position: absolute; inset: 0; overflow: auto; }
  .failed { position: absolute; inset: 0; z-index: 1; display: grid; place-items: center; margin: 0; padding: 24px; text-align: center; font-size: 14px; color: var(--cds-text-secondary); pointer-events: none; }
  .pages {
    display: flex; flex-direction: column; align-items: center;
    width: max-content; min-width: 100%; box-sizing: border-box;
  }
  /* Pages stay white in every theme */
  .page {
    flex: none; background: #fff;
    box-shadow: 0 1px 2px rgba(0, 0, 0, .18), 0 2px 8px rgba(0, 0, 0, .10);
  }
  .page :global(canvas) { display: block; width: 100%; height: 100%; }
</style>
