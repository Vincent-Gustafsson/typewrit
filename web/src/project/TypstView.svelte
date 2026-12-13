<script lang="ts">
  import { onMount, flushSync } from "svelte";

  // svg: typst.ts's whole document (all pages in one SVG). Each page gets its own box, like the PDF viewer;
  // glyphs and clip paths stay in one hidden SVG that the pages refer to. Zoom is CSS only: SVG stays sharp.
  let { svg, zoom = $bindable(1), fit = $bindable(true), pages = $bindable(0) }: { svg?: string; zoom?: number; fit?: boolean; pages?: number } = $props();

  const PT = 96 / 72;
  const PAD = 24;
  const GAP = 16;
  const MIN = 0.25;
  const MAX = 5;
  const clamp = (z: number) => Math.min(MAX, Math.max(MIN, z));

  let scroller: HTMLDivElement;
  let shared: HTMLDivElement;
  let sizes = $state<{ w: number; h: number }[]>([]);
  $effect(() => { pages = sizes.length; });

  const ratio = () => window.devicePixelRatio || 1;
  const snap = (v: number) => Math.round(v * ratio()) / ratio();
  const fitZoom = (s: { w: number }[]) => clamp((scroller.clientWidth - 2 * PAD) / Math.max(...s.map((p) => p.w)));

  const NS = "http://www.w3.org/2000/svg";
  function show(source: string) {
    const doc = new DOMParser().parseFromString(source, "image/svg+xml");
    const root = doc.documentElement;
    if (root.nodeName !== "svg") return;
    const pageEls = [...root.children].filter((e) => e.classList.contains("typst-page"));
    const next = pageEls.map((g) => ({ w: +(g.getAttribute("data-page-width") ?? 0) * PT, h: +(g.getAttribute("data-page-height") ?? 0) * PT }));
    const defs = document.createElementNS(NS, "svg");
    defs.setAttribute("class", "typst-doc");
    defs.setAttribute("width", "0");
    defs.setAttribute("height", "0");
    for (const e of [...root.children]) if (e.nodeName === "defs" || e.nodeName === "style") defs.append(document.importNode(e, true));
    const pagesSvg = pageEls.map((g) => {
      const s = document.createElementNS(NS, "svg");
      s.setAttribute("class", "typst-doc");
      s.setAttribute("viewBox", `0 0 ${g.getAttribute("data-page-width")} ${g.getAttribute("data-page-height")}`);
      const page = document.importNode(g, true) as Element;
      page.removeAttribute("transform");
      s.append(page);
      return s;
    });
    flushSync(() => {
      sizes = next;
      if (fit) zoom = fitZoom(next);
    });
    shared.replaceChildren(defs);
    scroller.querySelectorAll(".page").forEach((box, i) => box.replaceChildren(pagesSvg[i]));
  }

  function setZoom(z: number, ax = scroller.clientWidth / 2, ay = scroller.clientHeight / 2) {
    z = clamp(z);
    if (z === zoom) return;
    const f = z / zoom;
    const x = scroller.scrollLeft + ax;
    const y = scroller.scrollTop + ay;
    flushSync(() => (zoom = z));
    scroller.scrollLeft = PAD + (x - PAD) * f - ax;
    scroller.scrollTop = PAD + (y - PAD) * f - ay;
  }

  export const zoomBy = (f: number) => { fit = false; setZoom(zoom * f); };
  export const actualSize = () => { fit = false; setZoom(1); };
  export const fitWidth = () => { fit = true; if (sizes.length) setZoom(fitZoom(sizes)); };

  $effect(() => { if (svg) show(svg); });

  onMount(() => {
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      fit = false;
      const r = scroller.getBoundingClientRect();
      setZoom(zoom * Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
    };
    scroller.addEventListener("wheel", wheel, { passive: false });
    const resize = new ResizeObserver(() => {
      if (fit && sizes.length) zoom = fitZoom(sizes);
    });
    resize.observe(scroller);
    return () => {
      scroller.removeEventListener("wheel", wheel);
      resize.disconnect();
    };
  });
</script>

<div class="viewer">
  <div class="shared" bind:this={shared}></div>
  <div class="scroller" bind:this={scroller}>
    <div class="pages" style="padding: {PAD}px; gap: {snap(GAP * zoom)}px">
      {#each sizes as p}
        <div class="page" style="width: {snap(p.w * zoom)}px; height: {snap(p.h * zoom)}px"></div>
      {/each}
    </div>
  </div>
</div>

<style>
  .viewer { position: absolute; inset: 0; background: var(--pdf-bg); }
  .shared { position: absolute; width: 0; height: 0; overflow: hidden; }
  .scroller { position: absolute; inset: 0; overflow: auto; }
  .pages {
    display: flex; flex-direction: column; align-items: center;
    width: max-content; min-width: 100%; box-sizing: border-box;
  }
  .page {
    flex: none; background: #fff;
    box-shadow: 0 1px 2px rgba(0, 0, 0, .18), 0 2px 8px rgba(0, 0, 0, .10);
  }
  .page :global(svg) { display: block; width: 100%; height: 100%; }
</style>
