// The page's side of the Typst worker: one compile at a time, and only the latest request waits
import { reportError } from "./report";

export type TypstDiagnostic = {
  file?: string; // a project file, or undefined inside a package
  where: string;
  line?: number;
  col?: number;
  endLine?: number;
  endCol?: number;
  error: boolean;
  msg: string;
};
export type TypstRequest = {
  seq: number; projectId: string; main: string; guest: boolean;
  texts: Record<string, string>; blobs: Record<string, string>;
};
export type TypstResult = { seq: number; ms: number; diagnostics: TypstDiagnostic[]; pdf?: Uint8Array; failure?: string };
export type TypstFiles = Pick<TypstRequest, 'main' | 'texts' | 'blobs'>;

export class Typst {
  private worker = new Worker(new URL('./typst.worker.ts', import.meta.url), { type: 'module' });
  private seq = 0;
  private waiting = new Map<number, (r: TypstResult) => void>();

  constructor(private projectId: string, private guest = false) {
    this.worker.onerror = (ev) => reportError(new Error(ev.message || 'Typst worker error'), 'typst worker');
    this.worker.onmessage = ({ data }: MessageEvent<TypstResult>) => {
      this.waiting.get(data.seq)?.(data);
      this.waiting.delete(data.seq);
    };
  }

  async compile(files: TypstFiles): Promise<TypstResult> {
    const seq = ++this.seq;
    return new Promise((resolve) => {
      this.waiting.set(seq, resolve);
      this.worker.postMessage({ ...files, seq, projectId: this.projectId, guest: this.guest } satisfies TypstRequest);
    });
  }

  destroy() {
    this.worker.terminate();
  }
}

export const formatDiagnostic = (d: TypstDiagnostic) =>
  `${d.where}${d.line ? `:${d.line}:${d.col}` : ''}: ${d.error ? 'error' : 'warning'}: ${d.msg}`;
