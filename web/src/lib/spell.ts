// The page's side of the spell checker's worker (lib/spell.worker.ts). The worker, and with it Harper's
// 20 MB of WebAssembly, is only started the first time something is checked.
import { reportError } from './report';
import type { SpellLanguage } from './spell-mask';

// The languages a project can be checked in. The first is the default.
export const spellLanguages = [
  { id: 'en-US', label: 'English (US)' },
  { id: 'en-GB', label: 'English (UK)' },
] as const;
export type SpellLocale = (typeof spellLanguages)[number]['id'];
/** The stored value is shared and editable by anyone in the project: anything unknown is the default */
export const spellLocale = (v: unknown): SpellLocale => spellLanguages.find((l) => l.id === v)?.id ?? spellLanguages[0].id;

export type SpellLint = {
  from: number; to: number; // offsets in the text that was checked
  kind: string; message: string;
  suggestions: { kind: 'replace' | 'remove' | 'insert'; text: string }[];
};
export type SpellRequest = { seq: number; text: string; language: SpellLanguage; words: string[]; locale: SpellLocale };
export type SpellResult = { seq: number; lints: SpellLint[]; failure?: string };

export class Spell {
  private worker?: Worker;
  private seq = 0;
  private waiting = new Map<number, (lints: SpellLint[] | undefined) => void>();
  private broken = false;

  /** The lints of `text` (one request at a time is answered: older ones get undefined), or undefined if the checker can't run here */
  check(text: string, language: SpellLanguage, words: string[], locale: SpellLocale): Promise<SpellLint[] | undefined> {
    if (this.broken) return Promise.resolve(undefined);
    const worker = (this.worker ??= this.start());
    for (const [seq, done] of this.waiting) {
      done(undefined);
      this.waiting.delete(seq);
    }
    const seq = ++this.seq;
    return new Promise((resolve) => {
      this.waiting.set(seq, resolve);
      worker.postMessage({ seq, text, language, words, locale } satisfies SpellRequest);
    });
  }

  private start() {
    const worker = new Worker(new URL('./spell.worker.ts', import.meta.url), { type: 'module' });
    worker.onerror = (ev) => this.fail(ev.message || 'Spell check worker error');
    worker.onmessage = ({ data }: MessageEvent<SpellResult>) => {
      if (data.failure) return this.fail(data.failure);
      this.waiting.get(data.seq)?.(data.lints);
      this.waiting.delete(data.seq);
    };
    return worker;
  }

  // An old browser, or the file couldn't be fetched: stop trying, and tell us once
  private fail(message: string) {
    if (!this.broken) reportError(new Error(message), 'spell worker');
    this.broken = true;
    for (const done of this.waiting.values()) done(undefined);
    this.waiting.clear();
    this.worker?.terminate();
  }

  destroy() {
    this.broken = true;
    this.worker?.terminate();
    for (const done of this.waiting.values()) done(undefined);
    this.waiting.clear();
  }
}
