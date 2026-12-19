<script lang="ts">
  // One Monaco model per file, each bound to its Y.Text, so undo, cursor and scroll stay per file
  import { onMount, tick } from 'svelte';
  import * as monaco from 'monaco-editor';
  import EditorWorker from 'monaco-editor/editor/editor.worker?worker';
  import { MonacoBinding } from 'y-monaco';
  import * as Y from 'yjs';
  import type { Awareness } from 'y-protocols/awareness';
  import { registerLatex } from '../lib/latex-language';
  import { registerTypst } from '../lib/typst-language';
  import { hexOf } from '../lib/people';
  import { applyCarbonTheme } from '../lib/monaco-theme';
  import { editorSettings, type EditorSettings } from '../lib/editor-settings';
  import { kits, languageOf, toSnippet, usePackage, type Snippet } from '../lib/kits';
  import type { Sym } from '../lib/symbols';
  import { registerLatexCompletion, setCompletionFiles } from '../lib/latex-completion';
  import { registerPathCompletion } from '../lib/typst-completion';
  import type { LatexError } from '../lib/latex-log';
  import { placeOf, DRAFT, type CommentItem } from '../lib/comments';

  let { files, text, path, mainFile, awareness, theme, errors = [], readOnly = false, onscroll, oncursor, comments = [], activeComment, onmarks, onpick, oncomment }: {
    files: Y.Map<unknown>; text: Y.Text; path: string; mainFile: string; awareness?: Awareness; theme: string; errors?: LatexError[];
    readOnly?: boolean;
    comments?: CommentItem[]; activeComment?: string; // the comments of every file (and the draft); this shows the ones in the open file
    onmarks?: (tops: Record<string, number>, lost: string[]) => void; // where each one's text is on screen (px from the top of the editor)
    onpick?: (id: string | undefined) => void; // a click on commented text (undefined: a click elsewhere)
    oncomment?: () => void; // Ctrl+Alt+M or "Comment" in the right-click menu
    oncursor?: (line: number) => void; // the cursor's line (the outline marks its section)
    onscroll?: (line: number) => void; // the line at the top, with a fraction (Markdown's preview follows it)
  } = $props();

  const kitOf = (p: string) => {
    const l = languageOf(p);
    return l === 'plaintext' ? undefined : kits[l];
  };

  self.MonacoEnvironment = { getWorker: () => new EditorWorker() };
  registerLatex();
  registerTypst();
  registerLatexCompletion();
  registerPathCompletion();

  let el: HTMLDivElement;
  let editor = $state.raw<monaco.editor.IStandaloneCodeEditor>();

  // Where someone else's cursor is (y-monaco keeps it in their awareness as a Yjs relative position)
  type Remote = { user?: { id: string }; file?: string; selection?: { head?: Y.RelativePosition } };
  function cursorOf(s: Remote) {
    const model = editor?.getModel();
    if (!model || !text.doc || !s.selection?.head) return;
    const abs = Y.createAbsolutePositionFromRelativePosition(s.selection.head, text.doc);
    return abs && abs.type === text ? model.getPositionAt(abs.index) : undefined;
  }

  // Their cursor lines in the scrollbar (the overview ruler), in their colour
  let marks: monaco.editor.IEditorDecorationsCollection | undefined;
  function showMarks() {
    if (!editor || !awareness) return;
    const out: monaco.editor.IModelDeltaDecoration[] = [];
    for (const [client, s] of awareness.getStates() as Map<number, Remote>) {
      if (client === awareness.clientID || s.file !== path || !s.user) continue;
      const at = cursorOf(s);
      if (at) out.push({ range: new monaco.Range(at.lineNumber, 1, at.lineNumber, 1), options: { overviewRuler: { color: hexOf(s.user.id, theme === 'g100'), position: monaco.editor.OverviewRulerLane.Full } } });
    }
    (marks ??= editor.createDecorationsCollection()).set(out);
  }

  /** Scrolls to someone's cursor (the view only: ours stays); false if they have none in this file */
  export function reveal(client: number) {
    const at = editor && cursorOf((awareness?.getStates() as Map<number, Remote> | undefined)?.get(client) ?? {});
    if (!at) return false;
    editor!.revealPositionInCenter(at);
    return true;
  }

  /** The text to comment on: the selection, or without one the line the cursor is on (the nearest line with text if it is blank) */
  export function selection() {
    const sel = editor?.getSelection();
    const model = editor?.getModel();
    if (!editor || !model || !sel) return;
    let range: monaco.Range | undefined = sel.isEmpty() ? undefined : sel;
    if (!range) {
      const n = model.getLineCount();
      for (let d = 0; d < n && !range; d++) {
        for (const line of d ? [sel.startLineNumber + d, sel.startLineNumber - d] : [sel.startLineNumber]) {
          if (line < 1 || line > n || !model.getLineContent(line).trim()) continue;
          range = new monaco.Range(line, model.getLineFirstNonWhitespaceColumn(line), line, model.getLineLastNonWhitespaceColumn(line));
          break;
        }
      }
    }
    if (!range) return;
    return { from: model.getOffsetAt(range.getStartPosition()), to: model.getOffsetAt(range.getEndPosition()), quote: model.getValueInRange(range).slice(0, 200) };
  }

  // The commented text, marked in the editor, and where each mark is on screen for the cards beside it
  let commentMarks: monaco.editor.IEditorDecorationsCollection | undefined;
  let commentIds: string[] = [];
  let marksFrame = 0;
  function reportMarks() {
    cancelAnimationFrame(marksFrame);
    marksFrame = requestAnimationFrame(() => {
      if (!editor || !commentMarks) return;
      const tops: Record<string, number> = {};
      const lost: string[] = [];
      commentIds.forEach((id, i) => {
        const r = commentMarks!.getRange(i);
        if (!r) return;
        tops[id] = editor!.getTopForLineNumber(r.startLineNumber) - editor!.getScrollTop();
        if (r.isEmpty() && id !== DRAFT) lost.push(id); // its text has been deleted
      });
      onmarks?.(tops, lost);
    });
  }
  function showComments() {
    const model = editor?.getModel();
    if (!editor || !model) return;
    const here = comments.filter((c) => c.file === path);
    const found = here.flatMap((c) => {
      const at = placeOf(c, text);
      return at ? [{ id: c.id, at }] : [];
    });
    commentIds = found.map((f) => f.id);
    (commentMarks ??= editor.createDecorationsCollection()).set(found.map(({ id, at: [from, to] }) => ({
      range: monaco.Range.fromPositions(model.getPositionAt(from), model.getPositionAt(to)),
      options: {
        inlineClassName: id === DRAFT ? 'comment-hl comment-hl-draft' : id === activeComment ? 'comment-hl comment-hl-active' : 'comment-hl',
        stickiness: monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges,
      },
    })));
    reportMarks();
  }

  /** Scrolls to a comment's text */
  export function revealComment(id: string) {
    const i = commentIds.indexOf(id);
    const r = i >= 0 ? commentMarks?.getRange(i) : undefined;
    if (r) editor!.revealLineInCenterIfOutsideViewport(r.startLineNumber);
  }

  export function focus() {
    editor?.focus();
  }

  // Clamp, since the text may have got shorter since the compile started
  const lineOf = (line: number | null | undefined) => Math.min(line ?? Infinity, editor!.getModel()!.getLineCount());

  export function jump(line: number | null | undefined) {
    if (!editor || line === undefined) return;
    const l = lineOf(line);
    editor.revealLineInCenter(l);
    editor.setPosition({ lineNumber: l, column: 1 });
    editor.focus();
  }

  // A template at the cursor (replacing a selection), with its boxes to Tab through
  export function insert(s: Snippet) {
    if (!editor) return;
    if (s.needs) usePackage(files, mainFile, s.needs); // first, so the edit doesn't move the boxes
    editor.focus();
    (editor.getContribution('snippetController2') as unknown as { insert(t: string): void }).insert(toSnippet(s.body));
    if (s.suggest) editor.trigger('insert', 'editor.action.triggerSuggest', {});
  }

  // Wrap each selection in before…after and keep it selected, or unwrap it if it's already wrapped.
  // With nothing selected, the cursor ends up in between.
  export function wrap(before: string, after: string) {
    const ed = editor;
    const model = ed?.getModel();
    if (!ed || !model) return;
    const sels = ed.getSelections()!
      .map((s) => ({ start: model.getOffsetAt(s.getStartPosition()), end: model.getOffsetAt(s.getEndPosition()) }))
      .sort((a, b) => a.start - b.start);
    const src = model.getValue();
    const range = (a: number, b: number) => monaco.Range.fromPositions(model.getPositionAt(a), model.getPositionAt(b));
    const edits: monaco.editor.IIdentifiedSingleEditOperation[] = [];
    const next: [number, number][] = [];
    const size = before.length + after.length;
    let shift = 0;
    for (const { start, end } of sels) {
      const isWrapped = end > start && src.slice(start - before.length, start) === before && src.slice(end, end + after.length) === after;
      if (isWrapped) {
        edits.push({ range: range(start - before.length, start), text: '' }, { range: range(end, end + after.length), text: '' });
        next.push([start - before.length + shift, end - before.length + shift]);
        shift -= size;
      } else {
        edits.push({ range: range(start, start), text: before }, { range: range(end, end), text: after });
        next.push([start + before.length + shift, end + before.length + shift]);
        shift += size;
      }
    }
    ed.focus();
    ed.pushUndoStop();
    ed.executeEdits('format', edits);
    ed.setSelections(next.map(([a, b]) => monaco.Selection.fromPositions(model.getPositionAt(a), model.getPositionAt(b))));
    ed.pushUndoStop();
  }

  // The cursor's line(s) as a heading of that level, or plain text again (null)
  export function setHeading(level: number | null) {
    const ed = editor;
    const model = ed?.getModel();
    const kit = kitOf(path);
    if (!ed || !model || !kit) return;
    const lines = new Set(ed.getSelections()!.flatMap((s) =>
      Array.from({ length: s.endLineNumber - s.startLineNumber + 1 }, (_, i) => s.startLineNumber + i)));
    const edits = [...lines].map((n) => {
      const line = model.getLineContent(n);
      return { range: new monaco.Range(n, 1, n, line.length + 1), text: kit.heading(line, level) };
    });
    ed.focus();
    ed.pushUndoStop();
    ed.executeEdits('heading', edits);
    // An empty line became \section{}: the cursor goes between the braces
    const pos = ed.getPosition()!;
    const now = model.getLineContent(pos.lineNumber);
    if (level !== null && now.endsWith('{}')) ed.setPosition({ lineNumber: pos.lineNumber, column: now.length });
    else ed.setPosition({ lineNumber: pos.lineNumber, column: now.length + 1 });
    ed.pushUndoStop();
  }

  // A symbol at each cursor, with a space after it if a letter follows (\alpha x, not \alphax)
  export function insertSymbol(s: Sym) {
    const ed = editor;
    const model = ed?.getModel();
    const kit = kitOf(path);
    if (!ed || !model || !kit) return;
    const { text: t, pkg } = kit.symbol(s);
    if (pkg) usePackage(files, mainFile, pkg);
    const edits = ed.getSelections()!.map((sel) => {
      const nextChar = model.getValueInRange(new monaco.Range(sel.endLineNumber, sel.endColumn, sel.endLineNumber, sel.endColumn + 1));
      return { range: sel, text: t + (/[a-z]/i.test(nextChar) && /[a-z]$/i.test(t) ? ' ' : ''), forceMoveMarkers: true };
    });
    ed.focus();
    ed.pushUndoStop();
    ed.executeEdits('symbol', edits, (inverse) => inverse.map((op) => monaco.Selection.fromPositions(op.range.getEndPosition())));
    ed.pushUndoStop();
  }

  export function run(id: 'undo' | 'redo' | 'actions.find') {
    if (!editor) return;
    editor.focus();
    editor.trigger('toolbar', id, null);
  }

  type Open = { model: monaco.editor.ITextModel; binding: MonacoBinding; view: monaco.editor.ICodeEditorViewState | null };
  const open = new Map<Y.Text, Open>();
  let shown: Y.Text | undefined;
  let modelCount = 0;
  const settingsOptions = (s: EditorSettings): monaco.editor.IEditorOptions => ({
    fontSize: s.fontSize,
    lineHeight: Math.round(s.fontSize * 1.7),
    minimap: { enabled: s.minimap, renderCharacters: false },
    wordWrap: s.wordWrap ? 'on' : 'off',
  });

  const monacoLanguage = (p: string) => (/\.(bib|bst)$/i.test(p) ? 'latex' : languageOf(p));

  function show(ed: monaco.editor.IStandaloneCodeEditor, t: Y.Text, p: string) {
    if (shown === t) return;
    const prev = shown && open.get(shown);
    if (prev) prev.view = ed.saveViewState();
    let o = open.get(t);
    if (!o) {
      const uri = monaco.Uri.from({ scheme: 'inmemory', path: `/${++modelCount}/${p}` });
      const model = monaco.editor.createModel('', monacoLanguage(p), uri);
      o = { model, binding: new MonacoBinding(t, model, new Set([ed]), awareness), view: null };
      open.set(t, o);
    }
    ed.setModel(o.model);
    if (o.view) ed.restoreViewState(o.view);
    // y-monaco only redraws other people's cursors when they move
    (o.binding as unknown as { _rerenderDecorations?: () => void })._rerenderDecorations?.();
    shown = t;
  }

  // Deleted or renamed files (a rename is a new Y.Text) take their model with them
  function forgetGone() {
    const live = new Set(files.values());
    for (const [t, o] of open) {
      if (live.has(t) || t === shown) continue;
      o.binding.destroy();
      o.model.dispose();
      open.delete(t);
    }
  }

  onMount(() => {
    const ed = monaco.editor.create(el, {
      model: null,
      automaticLayout: true,
      fontFamily: "'IBM Plex Mono', ui-monospace, monospace",
      ...settingsOptions($editorSettings),
      scrollBeyondLastLine: false,
      padding: { top: 12 },
      renderLineHighlight: 'all',
      bracketPairColorization: { enabled: false },
      stickyScroll: { enabled: false },
      // LaTeX completion (lib/latex-completion.ts); math is tokenized as "string", so allow it there too
      quickSuggestions: { other: true, strings: true, comments: false },
      wordBasedSuggestions: 'off',
      suggest: { showWords: false },
    });
    setCompletionFiles(files);
    show(ed, text, path);
    editor = ed;
    // The Insert templates in the command palette too (F1), for the open file's kind
    for (const [lang, kit] of Object.entries(kits))
      kit.snippets.forEach((s, i) => ed.addAction({
        id: `typewrit.insert.${lang}.${i}`, label: `Insert: ${s.label}`, precondition: `editorLangId == ${lang} && !editorReadonly`, run: () => insert(s),
      }));
    // Ctrl+B / Ctrl+I (Ctrl+I was Monaco's "show suggestions"; Ctrl+Space still is)
    for (const [id, label, key] of [['bold', 'Bold', monaco.KeyCode.KeyB], ['italic', 'Italic', monaco.KeyCode.KeyI]] as const)
      ed.addAction({
        id: `typewrit.${id}`, label, keybindings: [monaco.KeyMod.CtrlCmd | key],
        precondition: '(editorLangId == latex || editorLangId == typst || editorLangId == markdown) && !editorReadonly',
        run: () => { const k = kitOf(path); if (k) wrap(...k[id]); },
      });
    ed.onDidChangeCursorPosition((e) => oncursor?.(e.position.lineNumber));
    ed.onDidScrollChange(reportMarks);
    ed.onDidContentSizeChange(reportMarks);
    ed.onDidChangeModelContent(reportMarks);
    ed.onDidChangeModel(() => showComments());
    ed.onMouseDown((e) => {
      const at = e.target.type === monaco.editor.MouseTargetType.CONTENT_TEXT ? e.target.position : null;
      const i = at ? commentIds.findIndex((id, k) => id !== DRAFT && commentMarks?.getRange(k)?.containsPosition(at)) : -1;
      onpick?.(i >= 0 ? commentIds[i] : undefined);
    });
    ed.addAction({
      id: 'typewrit.comment', label: 'Comment', keybindings: [monaco.KeyMod.CtrlCmd | monaco.KeyMod.Alt | monaco.KeyCode.KeyM],
      contextMenuGroupId: '9_cutcopypaste', contextMenuOrder: 5,
      run: () => oncomment?.(),
    });
    ed.onDidScrollChange(() => {
      const first = ed.getVisibleRanges()[0];
      if (!first || !onscroll) return;
      const line = first.startLineNumber;
      const y0 = ed.getTopForLineNumber(line);
      const y1 = ed.getTopForLineNumber(line + 1);
      onscroll(line + (y1 > y0 ? Math.max(0, ed.getScrollTop() - y0) / (y1 - y0) : 0));
    });
    files.observe(forgetGone);
    document.fonts.load("13.5px 'IBM Plex Mono'").then(() => monaco.editor.remeasureFonts());
    return () => {
      setCompletionFiles(undefined);
      files.unobserve(forgetGone);
      for (const o of open.values()) {
        o.binding.destroy();
        o.model.dispose();
      }
      ed.dispose();
    };
  });

  $effect(() => {
    if (editor) show(editor, text, path);
  });

  $effect(() => {
    if (!editor) return;
    void text; // after switching files
    const model = editor.getModel()!;
    monaco.editor.setModelMarkers(model, 'latex', errors.filter((e) => e.line !== undefined).map((e) => ({
      severity: monaco.MarkerSeverity.Error,
      message: e.msg,
      startLineNumber: lineOf(e.line),
      endLineNumber: lineOf(e.endLine ?? e.line),
      startColumn: e.col ?? 1,
      endColumn: e.endCol ?? model.getLineMaxColumn(lineOf(e.line)),
    })));
  });

  $effect(() => { editor?.updateOptions(settingsOptions($editorSettings)); });
  $effect(() => {
    void [editor, text, path, comments, activeComment];
    showComments();
  });

  // Their lines follow them as they move or as anyone types, and go when they switch file or leave
  $effect(() => {
    void [editor, text, path, theme];
    const doc = text?.doc; // the file can be gone by the time this cleans up (deleted while open)
    showMarks();
    awareness?.on('change', showMarks);
    doc?.on('update', showMarks);
    return () => {
      awareness?.off('change', showMarks);
      doc?.off('update', showMarks);
    };
  });
  $effect(() => { editor?.updateOptions({ readOnly, readOnlyMessage: { value: 'You can view this project, not edit it.' } }); });

  // Carbon swaps its CSS variables when the theme attribute changes; read them after that
  $effect(() => { const t = theme; tick().then(() => requestAnimationFrame(() => applyCarbonTheme(t))); });
</script>

<div class="monaco" bind:this={el}></div>

<style>
  .monaco { position: absolute; inset: 0; }
  /* A real text underline runs on unbroken across the syntax colours (a border breaks at every token) */
  :global(.comment-hl) {
    background: color-mix(in srgb, #4589ff 18%, transparent); cursor: pointer;
    text-decoration: underline solid color-mix(in srgb, #4589ff 70%, transparent) 2px; text-underline-offset: 3px; text-decoration-skip-ink: none;
  }
  :global(.comment-hl-active) { background: color-mix(in srgb, #4589ff 34%, transparent); text-decoration-color: #4589ff; }
  :global(.comment-hl-draft) { background: color-mix(in srgb, #4589ff 28%, transparent); text-decoration-style: dashed; cursor: text; }
</style>
