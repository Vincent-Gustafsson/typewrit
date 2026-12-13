<script lang="ts">
  import Renew from 'carbon-icons-svelte/lib/Renew.svelte';
  import Download from 'carbon-icons-svelte/lib/Download.svelte';
  import { preview } from '../lib/latex-lite';

  let { theme }: { theme: string } = $props();

  // Monaco is a big download: load it after the page, keep the card hidden until it has drawn
  const MiniEditor = import('./MiniEditor.svelte').then((m) => m.default);
  let ready = $state(false);

  let source = $state(String.raw`\documentclass{article}
\title{Lab 2: Step response}
\author{You \and your lab partner}
\begin{document}
\maketitle

% Go on, type something. It's live.
\section{Introduction}
Writing reports should be \textbf{fun}, not a
fight with your toolchain. We measure a DC
motor with $\omega_c = 12$ rad/s.

\section{Results}
\begin{itemize}
\item Overshoot below 10\%
\item Settling time $\leq 0.4$ s
\item Coffee consumed: $\infty$
\end{itemize}
\end{document}
`);

  let compiling = $state(false);
  const page = $derived(preview(source));

  function recompile() {
    compiling = true;
    setTimeout(() => (compiling = false), 700);
  }
</script>

<div class="scene" class:ready>
  <div class="app">
    <div class="bar left"><span class="name">main.tex</span></div>
    <div class="bar">
      <span class="name">main.pdf</span>
      <span class="tools">
        <button class="icon" aria-label="Download PDF" tabindex="-1"><Download size={16} /></button>
        <button class="recompile" tabindex="-1" onclick={recompile}>Recompile <Renew size={16} /></button>
      </span>
    </div>

    <div class="editor">
      {#await MiniEditor then Editor}
        <Editor value={source} {theme} onchange={(v) => (source = v)} onready={() => (ready = true)} />
      {/await}
    </div>

    <div class="viewer">
      <div class="page" class:dim={compiling} aria-hidden="true">{@html page}<span class="folio">1</span></div>
    </div>
  </div>
</div>

<style>
  .app {
    display: grid; grid-template-columns: 312px 1fr; grid-template-rows: 40px 268px;
    width: min(592px, 100%);
    color: var(--cds-text-primary); background: var(--cds-layer-01); box-shadow: var(--surface-shadow);
    transition: transform .3s cubic-bezier(.2, .8, .2, 1);
  }
  /* Hover only: Monaco keeps focus, so :focus-within stayed lifted. No tilt: it blurs the text. */
  .app:hover { transform: translateY(-4px) scale(1.02); }

  .scene:not(.ready) .app { opacity: 0; pointer-events: none; }
  /* backwards, not both: the animation must let go afterwards or the hover lift stops working */
  .ready .app { animation: rise-in .7s cubic-bezier(.2, .9, .3, 1.15) backwards; }
  @keyframes rise-in { from { opacity: 0; transform: translateY(32px) scale(.94); } }

  .bar {
    display: flex; align-items: center; justify-content: space-between; padding-left: 16px;
    border-bottom: 1px solid var(--divider);
  }
  .bar.left { border-right: 1px solid var(--divider); }
  .name { font-size: 12px; color: var(--cds-text-secondary); }
  .tools { display: flex; align-items: center; height: 100%; }
  .icon {
    all: unset; display: grid; place-items: center; width: 40px; height: 39px; cursor: pointer;
    color: var(--cds-icon-primary, currentColor);
  }
  .icon :global(svg) { fill: currentColor; }
  .recompile {
    all: unset; display: flex; align-items: center; gap: 16px; height: 39px; padding: 0 12px; cursor: pointer;
    font-size: 12px; background: var(--btn-bg); color: var(--btn-fg);
  }
  .recompile:hover { background: var(--btn-hover); }
  .recompile :global(svg) { fill: currentColor; }

  .editor { position: relative; min-width: 0; border-right: 1px solid var(--divider); }

  .viewer {
    position: relative; overflow: hidden; display: flex; justify-content: center;
    padding: 4px 0; background: var(--pdf-bg);
  }
  .page {
    --z: .85;
    position: relative; flex: none; width: 196px; height: 260px; overflow: hidden;
    padding: calc(30px * var(--z)) calc(28px * var(--z));
    background: #fff; color: #161616; box-shadow: 0 1px 4px rgba(0, 0, 0, .25);
    font: calc(7.5px * var(--z)) / 1.45 "STIX Two Text", Georgia, serif; text-align: justify;
    transform-origin: top center; transition: opacity .2s;
  }
  .dim { opacity: .45; }
  .page :global(*) { font: inherit; }
  .page :global(h1) { font-size: 1.8em; text-align: center; margin: .3em 0; line-height: 1.2; }
  .page :global(.author) { text-align: center; text-indent: 0; margin-bottom: 1.4em; }
  .page :global(h2) { font-weight: 700; font-size: 1.2em; margin: 1.2em 0 .5em; }
  .page :global(h2 span) { margin-right: 1em; }
  .page :global(b) { font-weight: 700; }
  .page :global(i) { font-style: italic; }
  .page :global(sub), .page :global(sup) { font-size: .7em; }
  .page :global(p) { margin-bottom: .5em; text-indent: 1.4em; }
  .page :global(ul) { margin: .4em 0 .6em 2em; list-style: disc; }
  .folio { position: absolute; left: 0; right: 0; bottom: 6%; text-align: center; }

  @media (prefers-reduced-motion: reduce) {
    .app { transition: none; }
    .ready .app { animation: fade-in .3s backwards; }
    .app:hover { transform: none; }
    @keyframes fade-in { from { opacity: 0; } }
  }
</style>
