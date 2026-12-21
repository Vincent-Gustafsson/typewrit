// The page's side of the spell checkers, each in its own worker: Harper for English (lib/spell.worker.ts), Hunspell for
// the other languages (lib/spell-hunspell.worker.ts). Only the one the project's language needs is started, the first time something is checked.
import { reportError } from './report';
import type { SpellLanguage } from './spell-mask';

// The languages a project can be checked in. The first is the default.
export const spellLanguages = [
  { id: 'en-US', label: 'English (US)', menu: 'English (US)' },
  { id: 'en-GB', label: 'English (UK)', menu: 'English (UK)' },
  { id: 'fr', label: 'French', menu: 'French (spelling only)' },
  { id: 'de', label: 'German', menu: 'German (spelling only)' },
  { id: 'es', label: 'Spanish', menu: 'Spanish (spelling only)' },
  { id: 'sv', label: 'Swedish', menu: 'Swedish (spelling only)' },
] as const;
export type SpellLocale = (typeof spellLanguages)[number]['id'];
/** The stored value is shared and editable by anyone in the project: anything unknown counts as not chosen */
export const spellLocale = (v: unknown): SpellLocale | undefined => spellLanguages.find((l) => l.id === v)?.id;

export type SpellSuggestion = { kind: 'replace' | 'remove' | 'insert'; text: string };
export type SpellLint = {
  from: number; to: number; // offsets in the text that was checked
  kind: string; message: string;
  suggestions?: SpellSuggestion[]; // missing = ask with suggest() (Hunspell's are too slow to make for every word)
};
export type SpellRequest =
  | { seq: number; text: string; language: SpellLanguage; words: string[]; locale: SpellLocale }
  | { seq: number; suggest: string };
export type SpellResult = { seq: number; lints?: SpellLint[]; suggestions?: string[]; failure?: string };

type Engine = 'harper' | 'hunspell';
const engineOf = (locale: SpellLocale): Engine => (locale.startsWith('en') ? 'harper' : 'hunspell');

export class Spell {
  private worker?: Worker;
  private engine?: Engine;
  private seq = 0;
  private waiting = new Map<number, { check: boolean; done: (r?: SpellResult) => void }>();
  private broken = new Set<Engine>();
  private destroyed = false;

  /** `onloading` says when a checker is being downloaded and set up: from its start to its first answer */
  constructor(private onloading: (loading: boolean) => void = () => {}) {}

  /** The lints of `text` (only the newest check is answered: older ones get undefined), or undefined if the checker can't run here */
  async check(text: string, language: SpellLanguage, words: string[], locale: SpellLocale): Promise<SpellLint[] | undefined> {
    const engine = engineOf(locale);
    if (this.destroyed || this.broken.has(engine)) return;
    if (this.engine !== engine) {
      this.stop();
      this.worker = this.start(engine);
    }
    for (const [seq, w] of this.waiting) if (w.check) { this.waiting.delete(seq); w.done(); }
    return (await this.ask(true, { text, language, words, locale }))?.lints;
  }

  /** Corrections for a word the running checker didn't give any for */
  async suggest(word: string): Promise<SpellSuggestion[]> {
    const found = this.worker ? (await this.ask(false, { suggest: word }))?.suggestions : undefined;
    return (found ?? []).map((text) => ({ kind: 'replace', text }));
  }

  private ask(check: boolean, request: { suggest: string } | { text: string; language: SpellLanguage; words: string[]; locale: SpellLocale }) {
    const seq = ++this.seq;
    return new Promise<SpellResult | undefined>((done) => {
      this.waiting.set(seq, { check, done });
      this.worker!.postMessage({ seq, ...request } satisfies SpellRequest);
    });
  }

  private start(engine: Engine) {
    this.engine = engine;
    this.onloading(true);
    // Vite only bundles a worker whose URL is written out like this
    const worker = engine === 'harper'
      ? new Worker(new URL('./spell.worker.ts', import.meta.url), { type: 'module' })
      : new Worker(new URL('./spell-hunspell.worker.ts', import.meta.url), { type: 'module' });
    worker.onerror = (ev) => this.fail(engine, ev.message || 'Spell check worker error');
    worker.onmessage = ({ data }: MessageEvent<SpellResult>) => {
      if (data.failure) return this.fail(engine, data.failure);
      this.onloading(false);
      this.waiting.get(data.seq)?.done(data);
      this.waiting.delete(data.seq);
    };
    return worker;
  }

  private fail(engine: Engine, message: string) {
    if (!this.broken.has(engine)) reportError(new Error(message), 'spell worker');
    this.broken.add(engine);
    this.stop();
  }

  private stop() {
    this.worker?.terminate();
    this.worker = this.engine = undefined;
    this.onloading(false);
    for (const w of this.waiting.values()) w.done();
    this.waiting.clear();
  }

  destroy() {
    this.destroyed = true;
    this.stop();
  }
}
