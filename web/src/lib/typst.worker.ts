// Compiles Typst in a Web Worker: the project's files in, SVG pages (or a PDF) and diagnostics out
import { createTypstCompiler, createTypstRenderer, initOptions, loadFonts, MemoryAccessModel, type TypstCompiler, type TypstRenderer } from '@myriaddreamin/typst.ts';
import compilerWasm from '@myriaddreamin/typst-ts-web-compiler/pkg/typst_ts_web_compiler_bg.wasm?url';
import rendererWasm from '@myriaddreamin/typst-ts-renderer/pkg/typst_ts_renderer_bg.wasm?url';
import type { TypstRequest, TypstResult, TypstDiagnostic } from './typst';

const FONTS = [
  'DejaVuSansMono.ttf', 'DejaVuSansMono-Bold.ttf', 'DejaVuSansMono-BoldOblique.ttf', 'DejaVuSansMono-Oblique.ttf',
  'LibertinusSerif-Regular.otf', 'LibertinusSerif-Bold.otf', 'LibertinusSerif-BoldItalic.otf', 'LibertinusSerif-Italic.otf',
  'LibertinusSerif-Semibold.otf', 'LibertinusSerif-SemiboldItalic.otf',
  'NewCM10-Regular.otf', 'NewCM10-Bold.otf', 'NewCM10-BoldItalic.otf', 'NewCM10-Italic.otf',
  'NewCMMath-Regular.otf', 'NewCMMath-Bold.otf', 'NewCMMath-Book.otf',
];

let token = '';
const get = async (path: string) => {
  const res = await fetch(`/api${path}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
};

// Packages are fetched while compiling, which is synchronous: hence a synchronous request (fine in a worker)
const access = new MemoryAccessModel();
const packages = new Map<string, string | undefined>();
const registry = {
  resolve(spec: { namespace: string; name: string; version: string }, context: { untar(data: Uint8Array, cb: (path: string, data: Uint8Array, mtime: number) => void): void }) {
    if (spec.namespace !== 'preview') return undefined;
    const key = `${spec.name}-${spec.version}`;
    if (packages.has(key)) return packages.get(key);
    const req = new XMLHttpRequest();
    req.open('GET', `/api/typst/packages/preview/${key}.tar.gz`, false);
    req.setRequestHeader('Authorization', `Bearer ${token}`);
    req.overrideMimeType('text/plain; charset=x-user-defined');
    req.send();
    if (req.status !== 200) return undefined; // not remembered: a later compile tries again
    const dir = `/@memory/packages/preview/${spec.name}/${spec.version}`;
    context.untar(Uint8Array.from(req.responseText, (c) => c.charCodeAt(0)), (path, data, mtime) => access.insertFile(`${dir}/${path}`, data, new Date(mtime)));
    packages.set(key, dir);
    return dir;
  },
};

let ready: Promise<[TypstCompiler, TypstRenderer]> | undefined;
async function start(): Promise<[TypstCompiler, TypstRenderer]> {
  const fonts = await Promise.all(FONTS.map((f) => get(`/typst/fonts/${f}`)));
  const compiler = createTypstCompiler();
  const renderer = createTypstRenderer();
  await Promise.all([
    compiler.init({
      getModule: () => compilerWasm,
      beforeBuild: [loadFonts(fonts, { assets: false }), initOptions.withAccessModel(access), initOptions.withPackageRegistry(registry)],
    }),
    renderer.init({ getModule: () => rendererWasm }),
  ]);
  return [compiler, renderer];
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
  token = req.token;
  const t = performance.now();
  let out: TypstResult;
  try {
    const [compiler, renderer] = await (ready ??= start().catch((e) => { ready = undefined; throw e; }));
    await sync(compiler, req);
    const r = await compiler.compile({ mainFilePath: `/${req.main}`, format: req.pdf ? 1 : 0, diagnostics: 'full' });
    const diagnostics = ((r.diagnostics ?? []) as Raw[]).map(diagnostic);
    out = { seq: req.seq, ms: performance.now() - t, diagnostics };
    if (r.result && req.pdf) out.pdf = r.result;
    else if (r.result) {
      out.svg = await renderer.renderSvg({
        format: 'vector', artifactContent: r.result,
        data_selection: { body: true, defs: true, css: true, js: false },
      });
    }
    await compiler.evictCache(30);
  } catch (e) {
    out = { seq: req.seq, ms: performance.now() - t, diagnostics: [], failure: String((e as Error)?.message ?? e) };
  }
  (self as unknown as Worker).postMessage(out, out.pdf ? [out.pdf.buffer] : []);
}

// One at a time: the compiler isn't reentrant
let queue = Promise.resolve();
self.onmessage = ({ data }: MessageEvent<TypstRequest>) => { queue = queue.then(() => handle(data)); };
