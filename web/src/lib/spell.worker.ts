// Harper (English spelling and grammar) in a Web Worker. It runs on the device: the text never leaves the browser.
// The full build, not the slim one: only the full one understands Typst.
import { LocalLinter, Dialect } from 'harper.js';
import { binary } from 'harper.js/binary';
import type { SpellRequest, SpellResult, SpellLint } from './spell';

// What we show: spelling, repeated words and grammar. Harper's style opinions (title case, Oxford commas)
// and spacing rules are left out: masked LaTeX is full of blank runs, and they are not mistakes.
const SHOWN = new Set(['Spelling', 'Typo', 'Repetition', 'Grammar', 'Agreement']);
// harper.js's SuggestionKind: Replace, Remove, InsertAfter
const SUGGESTION = ['replace', 'remove', 'insert'] as const;
const DIALECT = { 'en-US': Dialect.American, 'en-GB': Dialect.British, sv: Dialect.American }; // Swedish never comes here

let linter: Promise<LocalLinter> | undefined;
let words = '';
let dialect = Dialect.American;

function start() {
  return (linter ??= (async () => {
    const l = new LocalLinter({ binary, dialect });
    await l.setup();
    return l;
  })());
}

// Harper counts characters (code points); the editor counts UTF-16 units. They only differ after an emoji or the like.
function utf16Offsets(text: string) {
  if (!/[\ud800-\udfff]/.test(text)) return undefined;
  const at: number[] = [];
  let u = 0;
  for (const ch of text) {
    at.push(u);
    u += ch.length;
  }
  at.push(u);
  return at;
}

onmessage = async ({ data }: MessageEvent<SpellRequest>) => {
  if ('suggest' in data) return; // Harper's lints carry their suggestions
  const reply = (r: Omit<SpellResult, 'seq'>) => postMessage({ seq: data.seq, ...r } satisfies SpellResult);
  try {
    const l = await start();
    if (DIALECT[data.locale] !== dialect) {
      dialect = DIALECT[data.locale];
      await l.setDialect(dialect);
      words = ''; // import the project's words again, in case the switch dropped them
    }
    const key = data.words.join('\n');
    if (key !== words) {
      await l.clearWords();
      if (data.words.length) await l.importWords(data.words);
      words = key;
    }
    const found = await l.lint(data.text, { language: data.language });
    const at = utf16Offsets(data.text);
    const lints: SpellLint[] = [];
    for (const x of found) {
      const kind = x.lint_kind();
      // A lone letter is a unit ("5 s") or an initial ("K. Åström"), not a misspelling
      if (SHOWN.has(kind) && !(kind === 'Spelling' && /^\p{L}\.?$/u.test(x.get_problem_text()))) {
        const span = x.span();
        lints.push({
          from: at ? at[span.start] : span.start,
          to: at ? at[span.end] : span.end,
          kind,
          message: x.message(),
          suggestions: x.suggestions().slice(0, 5).map((s) => ({ kind: SUGGESTION[s.kind()] ?? 'replace', text: s.get_replacement_text() })),
        });
      }
      x.free();
    }
    reply({ lints });
  } catch (e) {
    reply({ lints: [], failure: e instanceof Error ? e.message : String(e) });
  }
};
