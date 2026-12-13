// The page's side of the Typst worker: one compile at a time, and only the latest request waits
import { getToken } from './auth';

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
  seq: number; token: string; projectId: string; main: string; pdf: boolean;
  texts: Record<string, string>; blobs: Record<string, string>;
};
export type TypstResult = { seq: number; ms: number; diagnostics: TypstDiagnostic[]; svg?: string; pdf?: Uint8Array; failure?: string };
export type TypstFiles = Pick<TypstRequest, 'main' | 'texts' | 'blobs'>;

export class Typst {
  private worker = new Worker(new URL('./typst.worker.ts', import.meta.url), { type: 'module' });
  private seq = 0;
  private waiting = new Map<number, (r: TypstResult) => void>();

  constructor(private projectId: string) {
    this.worker.onmessage = ({ data }: MessageEvent<TypstResult>) => {
      this.waiting.get(data.seq)?.(data);
      this.waiting.delete(data.seq);
    };
  }

  async compile(files: TypstFiles, pdf = false): Promise<TypstResult> {
    const seq = ++this.seq;
    const token = await getToken();
    return new Promise((resolve) => {
      this.waiting.set(seq, resolve);
      this.worker.postMessage({ ...files, seq, token, projectId: this.projectId, pdf } satisfies TypstRequest);
    });
  }

  destroy() {
    this.worker.terminate();
  }
}

export const formatDiagnostic = (d: TypstDiagnostic) =>
  `${d.where}${d.line ? `:${d.line}:${d.col}` : ''}: ${d.error ? 'error' : 'warning'}: ${d.msg}`;
