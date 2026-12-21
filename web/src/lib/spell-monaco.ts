// The spell checker's results in Monaco: wavy underlines (markers), and what is under a position for the editor's own menu
// (Editor.svelte: right-click, the menu key, Ctrl+.). There is no code action provider on purpose: that would bring Monaco's own
// quick-fix widget and lightbulb, which look nothing like the rest of the app.
import * as monaco from 'monaco-editor';
import type { SpellLint } from './spell';

const OWNER = 'spelling';
// What is underlined in a model. Each range is also a decoration (invisible), because those move as people type and
// the lint's own offsets don't: a fix must land on the word the person sees.
type Found = { lint: SpellLint; id: string; word: string };
const found = new Map<string, Found[]>(); // model uri -> what is underlined

const rangeOf = (model: monaco.editor.ITextModel, l: SpellLint) =>
  monaco.Range.fromPositions(model.getPositionAt(l.from), model.getPositionAt(l.to));

/** What "Ignore" remembers: the same kind of lint on the same text, wherever it is */
export const ignoreKey = (lint: SpellLint, word: string) => `${lint.kind}|${word}`;

/**
 * Underlines the lints of the model's current text (the text that was checked must still be the model's value).
 * `ignored` holds the ignoreKey()s to leave out.
 */
export function showSpelling(model: monaco.editor.ITextModel, lints: SpellLint[], ignored: ReadonlySet<string>) {
  const uri = model.uri.toString();
  const shown = lints
    .map((lint) => ({ lint, range: rangeOf(model, lint) }))
    .map((s) => ({ ...s, word: model.getValueInRange(s.range) }))
    .filter((s) => !ignored.has(ignoreKey(s.lint, s.word)));
  const ids = model.deltaDecorations(
    found.get(uri)?.map((f) => f.id) ?? [],
    shown.map((s) => ({ range: s.range, options: { description: 'typewrit-spelling', stickiness: monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges } })),
  );
  found.set(uri, shown.map((s, i) => ({ lint: s.lint, id: ids[i], word: s.word })));
  monaco.editor.setModelMarkers(model, OWNER, shown.map(({ lint, range }) => ({
    // Misspellings are warnings; repeated words and grammar are hints
    severity: lint.kind === 'Spelling' || lint.kind === 'Typo' ? monaco.MarkerSeverity.Warning : monaco.MarkerSeverity.Info,
    message: `${lint.message}\nRight-click for suggestions.`,
    source: 'Spelling and grammar',
    startLineNumber: range.startLineNumber, startColumn: range.startColumn, endLineNumber: range.endLineNumber, endColumn: range.endColumn,
  })));
}

export function clearSpelling(model: monaco.editor.ITextModel) {
  const uri = model.uri.toString();
  const old = found.get(uri);
  found.delete(uri);
  if (old && !model.isDisposed()) model.deltaDecorations(old.map((f) => f.id), []);
  monaco.editor.setModelMarkers(model, OWNER, []);
}

export type SpellHit = { lint: SpellLint; range: monaco.Range; word: string };

/** The underlined word at (or right after) a position, if its text is still what was checked */
export function spellingAt(model: monaco.editor.ITextModel, position: monaco.Position): SpellHit | undefined {
  for (const f of found.get(model.uri.toString()) ?? []) {
    const range = model.getDecorationRange(f.id);
    if (!range || range.isEmpty() || !range.containsPosition(position)) continue;
    if (model.getValueInRange(range) !== f.word) continue; // edited since: the next check decides
    return { lint: f.lint, range, word: f.word };
  }
}

export const suggestionLabel = (s: SpellLint['suggestions'][number], word: string) =>
  s.kind === 'remove' ? `Remove “${shorten(word)}”` : s.kind === 'insert' ? `Insert “${shorten(s.text)}”` : shorten(s.text);

export function applySuggestion(editor: monaco.editor.IStandaloneCodeEditor, hit: SpellHit, s: SpellLint['suggestions'][number]) {
  const range = s.kind === 'insert' ? monaco.Range.fromPositions(hit.range.getEndPosition()) : hit.range;
  editor.pushUndoStop();
  editor.executeEdits('spelling', [{ range, text: s.kind === 'remove' ? '' : s.text }]);
  editor.pushUndoStop();
}

export const shorten = (s: string, max = 24) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);
