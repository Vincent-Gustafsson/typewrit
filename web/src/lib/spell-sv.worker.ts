// Swedish spelling in a Web Worker: Hunspell (WebAssembly) with the word list of dictionary-sv (LGPL-3.0, served
// unchanged from our own origin). It runs on the device: the text never leaves the browser. Spelling only, no grammar.
import { loadModule } from '@farscrl/hunspell-wasm';
// By path: the package's "exports" only offers a Node loader, not the two files
import affUrl from '../../node_modules/dictionary-sv/index.aff?url';
import dicUrl from '../../node_modules/dictionary-sv/index.dic?url';
import type { SpellRequest, SpellResult, SpellLint } from './spell';

// Words, with what Swedish glues into them: "IT-system", "EU:s"
const WORD = /[\p{L}\p{M}\p{N}_]+(?:[-'’:][\p{L}\p{M}\p{N}_]+)*/gu;
// "t.ex.", "bl.a.": not words to look up
const ABBREVIATION = /(?<![\p{L}\p{M}])\p{L}{1,4}(?:\.\p{L}{1,4})+\.?/gu;
// Written without dots, and not in the word list
const DOTLESS = new Set(['osv', 'dvs']);
// A unit with its prefix ("nF", "kHz", "mV"). Only skipped right after a number, so that it can't hide a typo in the text.
const UNIT = /^[pnµμumcdkMG]?(F|H|Hz|V|A|W|Ω|Wh|s|m|g|K|J|Pa|N|C|T|S|B|bit|eV|mol)$/;
const AFTER_NUMBER = /\d\s*$/;

async function bytes(url: string) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Dictionary: ${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
}

let loading: Promise<ReturnType<Awaited<ReturnType<typeof loadModule>>['create']>> | undefined;
function start() {
  return (loading ??= (async () => {
    const [factory, aff, dic] = await Promise.all([loadModule(), bytes(affUrl), bytes(dicUrl)]);
    return factory.create(factory.mountBuffer(aff, 'sv.aff'), factory.mountBuffer(dic, 'sv.dic'));
  })());
}

// The project's words that the dictionary didn't have. Only these are ever removed again: removeWord() would
// just as happily take a real word out of the dictionary.
const added = new Set<string>();

onmessage = async ({ data }: MessageEvent<SpellRequest>) => {
  const reply = (r: Omit<SpellResult, 'seq'>) => postMessage({ seq: data.seq, ...r } satisfies SpellResult);
  try {
    const h = await start();
    if ('suggest' in data) {
      const word = data.suggest.replaceAll('’', "'");
      return reply({ suggestions: h.suggest(word).filter((s) => s.normalize() !== word.normalize()).slice(0, 5) });
    }
    const words = new Set(data.words);
    for (const w of added) if (!words.has(w)) { h.removeWord(w); added.delete(w); }
    for (const w of words) if (!added.has(w) && !h.spell(w)) { h.addWord(w); added.add(w); }

    const known = new Map<string, boolean>();
    const shortOrAcronym = (w: string) => w.length < 2 || w === w.toUpperCase();
    const correct = (w: string) => {
      let ok = known.get(w);
      if (ok === undefined) {
        ok = h.spell(w) || (w.includes('-') && w.split('-').every((p) => shortOrAcronym(p) || h.spell(p)));
        known.set(w, ok);
      }
      return ok;
    };
    const lints: SpellLint[] = [];
    for (const m of data.text.replace(ABBREVIATION, (a) => ' '.repeat(a.length)).matchAll(WORD)) {
      const word = m[0];
      // Numbers and names like "x_1", single letters and acronyms ("PID", "SVT:s") are not misspellings
      if (/[\p{N}_]/u.test(word) || shortOrAcronym(word.split(':')[0]) || DOTLESS.has(word.toLowerCase())) continue;
      if (UNIT.test(word) && AFTER_NUMBER.test(data.text.slice(Math.max(0, m.index - 8), m.index))) continue;
      if (!correct(word.replaceAll('’', "'")))
        lints.push({ from: m.index, to: m.index + word.length, kind: 'Spelling', message: 'Not in the Swedish dictionary.' });
    }
    reply({ lints });
  } catch (e) {
    reply({ failure: e instanceof Error ? e.message : String(e) });
  }
};
