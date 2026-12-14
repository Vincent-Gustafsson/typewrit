<script lang="ts">
  import { onMount, tick } from 'svelte';
  import * as monaco from 'monaco-editor';
  import EditorWorker from 'monaco-editor/editor/editor.worker?worker';
  import { registerLatex } from '../lib/latex-language';
  import { applyCarbonTheme } from '../lib/monaco-theme';

  import { runPeer, type Peer } from './peer';

  let { value, theme, peer, fontSize = 11, onchange, onready }: {
    value: string;
    theme: string;
    peer?: Peer;
    fontSize?: number;
    onchange?: (v: string) => void;
    onready?: () => void;
  } = $props();

  self.MonacoEnvironment = { getWorker: () => new EditorWorker() };
  registerLatex();

  let el: HTMLDivElement;
  let editor = $state.raw<monaco.editor.IStandaloneCodeEditor>();

  onMount(() => {
    applyCarbonTheme(theme);
    editor = monaco.editor.create(el, {
      value,
      language: 'latex',
      theme: 'carbon',
      automaticLayout: true,
      fontFamily: "'IBM Plex Mono', ui-monospace, monospace",
      fontSize,
      lineHeight: Math.round(fontSize * 1.7),
      lineNumbersMinChars: 2,
      minimap: { enabled: false },
      scrollBeyondLastLine: false,
      wordWrap: 'on',
      padding: { top: 10 },
      renderLineHighlight: 'all',
      renderLineHighlightOnlyWhenFocus: true,
      glyphMargin: false,
      folding: false,
      overviewRulerLanes: 0,
      hideCursorInOverviewRuler: true,
      scrollbar: { verticalScrollbarSize: 8, horizontalScrollbarSize: 8 },
      bracketPairColorization: { enabled: false },
      stickyScroll: { enabled: false },
      contextmenu: false,
    });
    editor.onDidChangeModelContent(() => onchange?.(editor!.getValue()));
    // Monaco measures glyphs at start; again once Plex Mono is in, then show the card
    document.fonts.load("12px 'IBM Plex Mono'").then(() => {
      monaco.editor.remeasureFonts();
      requestAnimationFrame(() => onready?.());
    });
    const stopPeer = peer && !matchMedia('(prefers-reduced-motion: reduce)').matches ? runPeer(editor, peer) : undefined;
    return () => {
      stopPeer?.();
      editor?.dispose();
    };
  });

  $effect(() => {
    const t = theme;
    if (editor) tick().then(() => requestAnimationFrame(() => applyCarbonTheme(t)));
  });
</script>

<div class="monaco" bind:this={el} style:--peer-color={peer?.color} style:--peer-name={peer ? `"${peer.name}"` : undefined}></div>

<style>
  .monaco { position: absolute; inset: 0; }
  .monaco :global(.peer-cursor) { position: relative; border-left: 2px solid var(--peer-color); margin-left: -1px; }
  .monaco :global(.peer-cursor::after) {
    content: var(--peer-name); position: absolute; top: -15px; left: -2px; padding: 0 4px; border-radius: 2px 2px 2px 0;
    font: 10px/15px "IBM Plex Sans", sans-serif; color: #fff; background: var(--peer-color); white-space: nowrap;
    pointer-events: none; z-index: 10;
  }
  .monaco :global(.peer-selection) { background: color-mix(in srgb, var(--peer-color) 30%, transparent); }
</style>
