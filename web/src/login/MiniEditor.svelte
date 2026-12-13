<script lang="ts">
  import { onMount, tick } from 'svelte';
  import * as monaco from 'monaco-editor';
  import EditorWorker from 'monaco-editor/editor/editor.worker?worker';
  import { registerLatex } from '../lib/latex-language';
  import { applyCarbonTheme } from '../lib/monaco-theme';

  let { value, theme, onchange, onready }: {
    value: string;
    theme: string;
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
      fontSize: 11,
      lineHeight: 19,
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
    return () => editor?.dispose();
  });

  $effect(() => {
    const t = theme;
    if (editor) tick().then(() => requestAnimationFrame(() => applyCarbonTheme(t)));
  });
</script>

<div class="monaco" bind:this={el}></div>

<style>
  .monaco { position: absolute; inset: 0; }
</style>
