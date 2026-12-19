// Project file paths: Typst inside image("…"), include "…", import "…", read("…"), csv("…"), bibliography("…")…
// Markdown inside ![](…) and [](…). Paths are relative to the current file; a leading "/" means the project's root.
import * as monaco from 'monaco-editor';
import { completionFiles } from './latex-completion';

const kinds: [RegExp, RegExp][] = [
  [/^(image)$/, /\.(png|jpe?g|gif|svg|webp|pdf)$/i],
  [/^(include|import)$/, /\.typ$/i],
  [/^(bibliography)$/, /\.(bib|ya?ml)$/i],
  [/^(csv|json|yaml|toml|xml|cbor|read)$/, /\.[a-z0-9]+$/i],
];

// "a/b/c.png" seen from "a/d/main.typ" is "../b/c.png"
function relative(from: string, to: string) {
  const a = from.split('/').slice(0, -1);
  const b = to.split('/');
  let i = 0;
  while (i < a.length && i < b.length - 1 && a[i] === b[i]) i++;
  return [...Array<string>(a.length - i).fill('..'), ...b.slice(i)].join('/');
}

let registered = false;
export function registerPathCompletion() {
  if (registered) return;
  registered = true;
  monaco.languages.registerCompletionItemProvider('typst', {
    triggerCharacters: ['"', '/'],
    provideCompletionItems(model, position) {
      const before = model.getLineContent(position.lineNumber).slice(0, position.column - 1);
      const m = before.match(/\b([a-z]+)\b\s*\(?\s*(?:[a-z-]+:\s*)?"([^"]*)$/);
      const kind = m && kinds.find(([name]) => name.test(m[1]));
      if (!m || !kind) return { suggestions: [] };
      const current = model.uri.path.replace(/^\/\d+\//, '');
      const startColumn = position.column - m[2].length;
      const range = new monaco.Range(position.lineNumber, startColumn, position.lineNumber, position.column);
      return {
        suggestions: completionFiles()
          .filter((p) => p !== current && kind[1].test(p))
          .sort()
          .map((p, i) => ({
            label: m[2].startsWith('/') ? `/${p}` : relative(current, p),
            kind: monaco.languages.CompletionItemKind.File,
            insertText: m[2].startsWith('/') ? `/${p}` : relative(current, p),
            range,
            sortText: String(i).padStart(4, '0'),
          })),
      };
    },
  });
  // Markdown: ![alt](… takes images, [text](… any project file; a URL gets nothing
  monaco.languages.registerCompletionItemProvider('markdown', {
    triggerCharacters: ['(', '/'],
    provideCompletionItems(model, position) {
      const before = model.getLineContent(position.lineNumber).slice(0, position.column - 1);
      const m = before.match(/(!?)\[[^\]]*\]\(([^)\s]*)$/);
      if (!m || /^[a-z][a-z0-9+.-]*:|^\/\/|^#/i.test(m[2])) return { suggestions: [] };
      const current = model.uri.path.replace(/^\/\d+\//, '');
      const range = new monaco.Range(position.lineNumber, position.column - m[2].length, position.lineNumber, position.column);
      const image = /\.(png|jpe?g|gif|svg|webp)$/i;
      return {
        suggestions: completionFiles()
          .filter((p) => p !== current && (!m[1] || image.test(p)))
          .sort()
          .map((p, i) => {
            const text = m[2].startsWith('/') ? `/${p}` : relative(current, p);
            return { label: text, kind: monaco.languages.CompletionItemKind.File, insertText: text, range, sortText: String(i).padStart(4, '0') };
          }),
      };
    },
  });
}
