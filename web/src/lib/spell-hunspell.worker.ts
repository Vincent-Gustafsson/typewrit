// Spelling for the languages Harper doesn't know, in a Web Worker: Hunspell (WebAssembly) with a word list per language
// (dictionary-sv, -es, -fr, -de; see tools/licenses.ts for their licences), served unchanged from our own origin.
// It runs on the device: the text never leaves the browser. Spelling only, no grammar. A word list is only downloaded
// when a project is in that language.
import { loadModule } from '@farscrl/hunspell-wasm';
// By path: the packages' "exports" only offer a Node loader, not the two files
import svAff from '../../node_modules/dictionary-sv/index.aff?url';
import svDic from '../../node_modules/dictionary-sv/index.dic?url';
import esAff from '../../node_modules/dictionary-es/index.aff?url';
import esDic from '../../node_modules/dictionary-es/index.dic?url';
import frAff from '../../node_modules/dictionary-fr/index.aff?url';
import frDic from '../../node_modules/dictionary-fr/index.dic?url';
import deAff from '../../node_modules/dictionary-de/index.aff?url';
import deDic from '../../node_modules/dictionary-de/index.dic?url';
import type { SpellRequest, SpellResult, SpellLint } from './spell';

type Language = 'sv' | 'es' | 'fr' | 'de';
const LANGUAGES: Record<Language, { aff: string; dic: string; name: string; dotless: string[] }> = {
  // Abbreviations that are written without dots (lower case), and not in the word list
  sv: { aff: svAff, dic: svDic, name: 'Swedish', dotless: ['osv', 'dvs', 'resp', 'pga', 'mfl', 'ev', 'fig', 'tab', 'avd', 'tel', 'pkt', 'avs', 'inkl', 'exkl', 'ang', 'etc', 'vs'] },
  es: { aff: esAff, dic: esDic, name: 'Spanish', dotless: ['uds', 'tab'] },
  fr: { aff: frAff, dic: frDic, name: 'French', dotless: ['resp', 'tab', 'nb', 'ca'] },
  de: { aff: deAff, dic: deDic, name: 'German', dotless: ['usw', 'bzw', 'vgl', 'ca', 'evtl', 'ggf', 'ggfs', 'inkl', 'exkl', 'bspw', 'zzgl', 'abb', 'tab', 'nr', 'bd', 'hrsg', 'max', 'min', 'etc', 'vs', 'fig', 'gl', 'abs', 'aufl', 'dr', 'prof'] },
};

// Words, with what languages glue into them: "IT-system", "EU:s", "l'équation", "peut-être"
const WORD = /[\p{L}\p{M}\p{N}_]+(?:[-'’:][\p{L}\p{M}\p{N}_]+)*/gu;
// "t.ex.", "bl.a.", "z.B.": not words to look up
const ABBREVIATION = /(?<![\p{L}\p{M}])\p{L}{1,4}(?:\.\p{L}{1,4})+\.?/gu;
// A unit with its prefix ("nF", "kHz", "mV"). Only skipped right after a number, so that it can't hide a typo in the text.
const UNIT = /^[pnµμumcdkMG]?(F|H|Hz|V|A|W|Ω|Wh|s|m|g|K|J|Pa|N|C|T|S|B|bit|eV|mol)$/;
const AFTER_NUMBER = /\d\s*$/;

async function bytes(url: string) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Dictionary: ${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
}

type Checker = Awaited<ReturnType<Awaited<ReturnType<typeof loadModule>>['create']>>;
let factory: ReturnType<typeof loadModule> | undefined;
// One checker per language, made the first time it is needed (a project switching language keeps the old one around)
const loaded = new Map<Language, Promise<{ h: Checker; added: Set<string> }>>();
function start(language: Language) {
  let one = loaded.get(language);
  if (!one) {
    one = (async () => {
      const f = await (factory ??= loadModule());
      const { aff, dic } = LANGUAGES[language];
      const [a, d] = await Promise.all([bytes(aff), bytes(dic)]);
      return { h: f.create(f.mountBuffer(a, `${language}.aff`), f.mountBuffer(d, `${language}.dic`)), added: new Set<string>() };
    })();
    loaded.set(language, one);
    one.catch(() => loaded.delete(language)); // try again next time
  }
  return one;
}

let current: Language = 'sv'; // what the last check was in: suggestions are for that language

onmessage = async ({ data }: MessageEvent<SpellRequest>) => {
  const reply = (r: Omit<SpellResult, 'seq'>) => postMessage({ seq: data.seq, ...r } satisfies SpellResult);
  try {
    if ('suggest' in data) {
      const { h } = await start(current);
      const word = data.suggest.replaceAll('’', "'");
      return reply({ suggestions: h.suggest(word).filter((s) => s.normalize() !== word.normalize()).slice(0, 5) });
    }
    const language = data.locale as Language;
    if (!LANGUAGES[language]) throw new Error(`No word list for ${data.locale}`);
    current = language;
    const { h, added } = await start(language);
    // The project's words that the word list didn't have. Only these are ever removed again: removeWord() would
    // just as happily take a real word out of the dictionary.
    const words = new Set(data.words);
    for (const w of added) if (!words.has(w)) { h.removeWord(w); added.delete(w); }
    for (const w of words) if (!added.has(w) && !h.spell(w)) { h.addWord(w); added.add(w); }

    const { dotless, name } = LANGUAGES[language];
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
      if (/[\p{N}_]/u.test(word) || shortOrAcronym(word.split(':')[0]) || dotless.includes(word.toLowerCase())) continue;
      if (UNIT.test(word) && AFTER_NUMBER.test(data.text.slice(Math.max(0, m.index - 8), m.index))) continue;
      if (!correct(word.replaceAll('’', "'")))
        lints.push({ from: m.index, to: m.index + word.length, kind: 'Spelling', message: `Not in the ${name} dictionary.` });
    }
    reply({ lints });
  } catch (e) {
    reply({ failure: e instanceof Error ? e.message : String(e) });
  }
};
