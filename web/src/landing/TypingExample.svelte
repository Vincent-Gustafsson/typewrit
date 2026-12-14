<script lang="ts">
  // Source typed out piece by piece, with the result next to it following along
  type Format = 'latex' | 'typst' | 'markdown';

  type Piece = { src: string; kind: 'markup' | 'head' | 'text' | 'math' };
  const examples: Record<Format, Piece[]> = {
    latex: [
      { src: '\\section{', kind: 'markup' }, { src: 'Theory', kind: 'head' }, { src: '}\n', kind: 'markup' },
      { src: 'The output follows ', kind: 'text' }, { src: '$y(t) = 1 - e^{-t/\\tau}$', kind: 'math' }, { src: '.', kind: 'text' },
    ],
    typst: [
      { src: '= ', kind: 'markup' }, { src: 'Theory', kind: 'head' }, { src: '\n', kind: 'markup' },
      { src: 'The output follows ', kind: 'text' }, { src: '$y(t) = 1 - e^(-t\\/tau)$', kind: 'math' }, { src: '.', kind: 'text' },
    ],
    markdown: [
      { src: '## ', kind: 'markup' }, { src: 'Theory', kind: 'head' }, { src: '\n', kind: 'markup' },
      { src: 'The output follows ', kind: 'text' }, { src: '$y(t) = 1 - e^{-t/\\tau}$', kind: 'math' }, { src: '.', kind: 'text' },
    ],
  };
  const math = '<i>y</i>(<i>t</i>) = 1 − <i>e</i><sup>−<i>t</i>/<i>τ</i></sup>';
  const names: Record<Format, string> = { latex: 'LaTeX', typst: 'Typst', markdown: 'Markdown' };

  let format = $state<Format>('latex');
  let typed = $state(0);
  const pieces = $derived(examples[format]);
  const total = $derived(pieces.reduce((n, p) => n + p.src.length, 0));

  const still = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  $effect(() => {
    const length = total;
    if (still) {
      typed = length;
      return;
    }
    typed = 0;
    let timer: ReturnType<typeof setTimeout>;
    const step = () => {
      if (typed < length) {
        typed++;
        timer = setTimeout(step, 40 + Math.random() * 70);
      } else {
        timer = setTimeout(() => { typed = 0; timer = setTimeout(step, 600); }, 2600);
      }
    };
    timer = setTimeout(step, 500);
    return () => clearTimeout(timer);
  });

  const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const visible = $derived.by(() => {
    let left = typed;
    return pieces.map((p) => {
      const text = p.src.slice(0, Math.max(0, left));
      left -= p.src.length;
      return { ...p, text, done: text.length === p.src.length };
    });
  });
  const source = $derived(
    visible.map((p) => (p.kind === 'markup' ? `<span class="k">${escape(p.text)}</span>` : p.kind === 'math' ? `<span class="m">${escape(p.text)}</span>` : escape(p.text))).join(''),
  );
  const heading = $derived(visible.filter((p) => p.kind === 'head').map((p) => p.text).join(''));
  const body = $derived(visible.filter((p) => p.kind === 'text' || (p.kind === 'math' && p.done)).map((p) => (p.kind === 'math' ? math : escape(p.text))).join(''));
</script>

<div class="example">
  <div class="tabs" role="tablist" aria-label="Format">
    {#each Object.keys(examples) as f (f)}
      <button role="tab" aria-selected={format === f} class:on={format === f} onclick={() => (format = f as Format)}>{names[f as Format]}</button>
    {/each}
  </div>
  <div class="pair">
    <pre class="src" aria-label="Source">{@html source}<span class="caret"></span></pre>
    <div class="out" class:web={format === 'markdown'} aria-live="off">
      {#if heading}<h3>{#if format !== 'markdown'}<span class="n">1</span>{/if}{heading}</h3>{/if}
      <p>{@html body}</p>
    </div>
  </div>
</div>

<style>
  .tabs { display: flex; gap: 24px; margin-bottom: 16px; }
  .tabs button {
    all: unset; cursor: pointer; padding-bottom: 6px; font-size: 14px; color: var(--cds-text-secondary);
  }
  .tabs button.on { color: var(--cds-text-primary); box-shadow: inset 0 -2px var(--cds-interactive, #0f62fe); }
  .tabs button:focus-visible { outline: 2px solid var(--cds-focus); outline-offset: 2px; }
  .pair { display: grid; grid-template-columns: 1fr 1fr; border: 1px solid var(--cds-border-subtle-01, #e0e0e0); min-height: 200px; }
  .src {
    margin: 0; padding: 24px; white-space: pre-wrap; word-break: break-word;
    font: 14px/1.9 'IBM Plex Mono', monospace; background: var(--cds-layer-01); color: var(--cds-text-primary);
  }
  .src :global(.k) { color: #8a3ffc; }
  .src :global(.m) { color: #0f62fe; }
  :global([theme='g100']) .src :global(.k) { color: #be95ff; }
  :global([theme='g100']) .src :global(.m) { color: #78a9ff; }
  .caret { display: inline-block; width: 2px; height: 1.2em; margin-left: 1px; vertical-align: text-bottom; background: #0f62fe; animation: blink 1s steps(1) infinite; }
  @keyframes blink { 50% { opacity: 0; } }
  .out { padding: 24px; background: #fff; color: #161616; font: 17px/1.55 'KaTeX_Main', Georgia, serif; }
  .out h3 { margin-bottom: 8px; font: 700 20px 'KaTeX_Main', Georgia, serif; }
  .out .n { display: inline-block; width: 30px; }
  .out :global(i) { font-family: 'KaTeX_Math', 'KaTeX_Main', serif; font-style: italic; }
  .out :global(sup) { font-size: .7em; vertical-align: super; line-height: 0; }
  .out.web { background: var(--cds-layer-02, #fff); color: var(--cds-text-primary); font: 16px/1.6 'IBM Plex Sans', sans-serif; }
  .out.web h3 { font: 600 24px 'IBM Plex Sans', sans-serif; padding-bottom: 6px; border-bottom: 1px solid var(--cds-border-subtle-01, #e0e0e0); }
  @media (max-width: 700px) { .pair { grid-template-columns: 1fr; } }
  @media (prefers-reduced-motion: reduce) { .caret { animation: none; } }
</style>
