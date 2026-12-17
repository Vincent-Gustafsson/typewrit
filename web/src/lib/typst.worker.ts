// Compiles Typst in a Web Worker: the project's files in, a PDF and diagnostics out
import { createTypstCompiler, initOptions, loadFonts, MemoryAccessModel, type TypstCompiler } from '@myriaddreamin/typst.ts';
import compilerWasm from '@myriaddreamin/typst-ts-web-compiler/pkg/typst_ts_web_compiler_bg.wasm?url';
import type { TypstRequest, TypstResult, TypstDiagnostic } from './typst';

const FONTS = [
  'DejaVuSansMono.ttf', 'DejaVuSansMono-Bold.ttf', 'DejaVuSansMono-BoldOblique.ttf', 'DejaVuSansMono-Oblique.ttf',
  'LibertinusSerif-Regular.otf', 'LibertinusSerif-Bold.otf', 'LibertinusSerif-BoldItalic.otf', 'LibertinusSerif-Italic.otf',
  'LibertinusSerif-Semibold.otf', 'LibertinusSerif-SemiboldItalic.otf',
  'NewCM10-Regular.otf', 'NewCM10-Bold.otf', 'NewCM10-BoldItalic.otf', 'NewCM10-Italic.otf',
  'NewCMMath-Regular.otf', 'NewCMMath-Bold.otf', 'NewCMMath-Book.otf',
];

const get = async (path: string) => {
  const res = await fetch(`/api${path}`);
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
};

// Packages are fetched while compiling, which is synchronous: hence a synchronous request (fine in a worker)
const access = new MemoryAccessModel();
const packages = new Map<string, string | undefined>();
let guest = false; // a guest (the demo) gets only packages the server already has
const registry = {
  resolve(spec: { namespace: string; name: string; version: string }, context: { untar(data: Uint8Array, cb: (path: string, data: Uint8Array, mtime: number) => void): void }) {
    if (spec.namespace !== 'preview') return undefined;
    const key = `${spec.name}-${spec.version}`;
    if (packages.has(key)) return packages.get(key);
    const req = new XMLHttpRequest();
    req.open('GET', `/api/typst/${guest ? 'guest/' : ''}packages/preview/${key}.tar.gz`, false);
    req.overrideMimeType('text/plain; charset=x-user-defined');
    req.send();
    if (req.status !== 200) return undefined; // not remembered: a later compile tries again
    const dir = `/@memory/packages/preview/${spec.name}/${spec.version}`;
    context.untar(Uint8Array.from(req.responseText, (c) => c.charCodeAt(0)), (path, data, mtime) => access.insertFile(`${dir}/${path}`, data, new Date(mtime)));
    packages.set(key, dir);
    return dir;
  },
};

let ready: Promise<TypstCompiler> | undefined;
async function start(): Promise<TypstCompiler> {
  const fonts = await Promise.all(FONTS.map((f) => get(`/typst/fonts/${f}`)));
  const compiler = createTypstCompiler();
  await compiler.init({
    getModule: () => compilerWasm,
    beforeBuild: [loadFonts(fonts, { assets: false }), initOptions.withAccessModel(access), initOptions.withPackageRegistry(registry)],
  });
  return compiler;
}

const texts = new Map<string, string>(); // what the compiler has now, by path
const shadows = new Map<string, string>(); // uploads it has, path -> blob
const blobs = new Map<string, Uint8Array>();

async function sync(compiler: TypstCompiler, req: TypstRequest) {
  for (const [path, blob] of Object.entries(req.blobs)) {
    if (shadows.get(path) === blob) continue;
    let bytes = blobs.get(blob);
    if (!bytes) blobs.set(blob, (bytes = await get(`/projects/${req.projectId}/blobs/${blob}`).catch(() => new Uint8Array())));
    compiler.mapShadow(`/${path}`, bytes);
    shadows.set(path, blob);
  }
  for (const [path, text] of Object.entries(req.texts)) {
    if (texts.get(path) === text) continue;
    compiler.addSource(`/${path}`, text);
    texts.set(path, text);
  }
  for (const map of [texts, shadows] as Map<string, string>[]) {
    for (const path of [...map.keys()]) {
      if (path in req.texts || path in req.blobs) continue;
      compiler.unmapShadow(`/${path}`);
      map.delete(path);
    }
  }
}

type Raw = { package: string; path: string; range: string; severity: string; message: string };
function diagnostic(d: Raw): TypstDiagnostic {
  // A guest only gets packages the server already has; say what to do instead of "package not found"
  const missing = guest && d.message.match(/^package not found \(searched for (@preview\/[^)]+)\)/);
  if (missing) d = { ...d, message: `${missing[1]} isn't available in the demo. Log in to use any Typst package.` };
  const m = d.range.match(/^(\d+):(\d+)-(\d+):(\d+)$/);
  // The in-memory file system says "access denied" for files that aren't there
  if (/access denied/.test(d.message) && m && !d.package && m[1] === m[3]) {
    const quoted = texts.get(d.path.replace(/^\//, ''))?.split('\n')[+m[1]]?.slice(+m[2], +m[4]);
    const name = quoted?.match(/^"(.*)"$/)?.[1];
    d = { ...d, message: name ? `file not found: ${name}` : 'file not found' };
  }
  return {
    file: d.package ? undefined : d.path.replace(/^\//, ''),
    where: d.package ? `${d.package}/${d.path.replace(/^\//, '')}` : d.path.replace(/^\//, ''),
    line: m ? +m[1] + 1 : undefined,
    col: m ? +m[2] + 1 : undefined,
    endLine: m ? +m[3] + 1 : undefined,
    endCol: m ? +m[4] + 1 : undefined,
    error: d.severity.toLowerCase() === 'error',
    msg: d.message,
  };
}

async function handle(req: TypstRequest) {
  const t = performance.now();
  let out: TypstResult;
  try {
    const compiler = await (ready ??= start().catch((e) => { ready = undefined; throw e; }));
    await sync(compiler, req);
    guest = req.guest;
    const r = await compiler.compile({ mainFilePath: `/${req.main}`, format: 1, diagnostics: 'full' });
    const diagnostics = ((r.diagnostics ?? []) as Raw[]).map(diagnostic);
    out = { seq: req.seq, ms: performance.now() - t, diagnostics };
    if (r.result) out.pdf = r.result;
    await compiler.evictCache(30);
  } catch (e) {
    out = { seq: req.seq, ms: performance.now() - t, diagnostics: [], failure: String((e as Error)?.message ?? e) };
  }
  (self as unknown as Worker).postMessage(out, out.pdf ? [out.pdf.buffer] : []);
}

// One at a time: the compiler isn't reentrant
let queue = Promise.resolve();
self.onmessage = ({ data }: MessageEvent<TypstRequest>) => { queue = queue.then(() => handle(data)); };
