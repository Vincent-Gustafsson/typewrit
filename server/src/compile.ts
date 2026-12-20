// LaTeX compiles: the server writes its own copy of the files (from the Yjs document) to
// PROJECTS_DIR/<id>/ and runs latexmk there. Debounced after edits, never two at once per project.
import { copyFile, mkdir, open, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, parse } from "node:path";
import { eq } from "drizzle-orm";
import * as Y from "yjs";
import { db } from "./db/index.ts";
import { compiles, projects } from "./db/schema.ts";
import { blobPath, cachePath, manifestPath, pdfPath, projectDir, safePath } from "./files.ts";
import { DISK, run, runSandboxed, trimFolder, UNAVAILABLE } from "./sandbox.ts";
import { diskLow, fullMessage } from "./storage.ts";
import { requestThumbnail } from "./thumbs.ts";
import { errorFields, log } from "./telemetry.ts";

const TIMEOUT = 20_000;
const MAX_RUNNING = 2;
const engines: Record<string, string> = { pdflatex: "-pdf", xelatex: "-pdfxe", lualatex: "-pdflua" };

type Result = { ok: boolean; log: string; timedOut: boolean; pages: number | null; warnings?: string };

// biber unpacks itself before it runs, and a compile may not run anything from its own folder: unpack it once, here
// (compiles may only write its lock file)
const biberDir = cachePath("biber");
const biberReady = mkdir(biberDir, { recursive: true })
  .then(() => run("biber", ["--version"], biberDir, { timeout: TIMEOUT, env: { PATH: process.env.PATH, HOME: biberDir, PAR_GLOBAL_TEMP: biberDir } }))
  .catch(() => {});

let running = 0;
const waiting: (() => void)[] = [];

// Every document is untrusted. The compile runs in sandbox.py (only its folder, TeX Live and the system; no /proc,
// no other projects, no network), with an empty environment, no shell escape and no latexmkrc (Perl).
export async function latexmk(dir: string, mainFile: string, engine: string, guest = false): Promise<Result> {
  await biberReady;
  if (await diskLow()) return { ok: false, log: fullMessage, timedOut: false, pages: null };
  if (running >= MAX_RUNNING) await new Promise<void>((r) => waiting.push(r));
  running++;
  try {
    // -g: always run; otherwise latexmk can decide nothing changed (e.g. after a file was deleted) and repeat the old error
    const command = ["latexmk", "-norc", engines[engine], "-g", "-synctex=1", "-interaction=nonstopmode", "-halt-on-error", "-file-line-error", "-no-shell-escape", mainFile];
    const env = { PATH: process.env.PATH, HOME: dir, TMPDIR: dir, TEXMFVAR: join(dir, ".texmf-var"), PAR_GLOBAL_TEMP: biberDir, openin_any: "p", openout_any: "p" };
    const stderr = { text: "" };
    const code = await runSandboxed(dir, command, { timeout: guest ? 10_000 : TIMEOUT, env, readonly: [biberDir], writable: [join(biberDir, "inc.lock")], stderr });
    // Whatever a compile leaves behind stays in the folder: empty it when it has grown too big
    const manifest = join(dir, ".typewrit", "files.json");
    const tracked = new Set(Object.keys(JSON.parse(await readFile(manifest, "utf8").catch(() => "{}")) as object));
    if (await trimFolder(dir, ".typewrit", tracked)) await rm(manifest, { force: true });
    if (code === UNAVAILABLE) {
      log.error("latex sandbox unavailable");
      return { ok: false, log: "Compiling is unavailable right now.", timedOut: false, pages: null };
    }
    if (code === DISK) return { ok: false, log: "The compile was stopped because it wrote too much.", timedOut: false, pages: null };
    let out = await readFile(join(dir, `${parse(mainFile).name}.log`), "utf8").catch(() => (code === null ? "Timed out" : "Compile failed"));
    // latexmk's own messages are in stderr too; only a bare "<program>: <file>: Permission denied" is worth adding
    const denied = code === 0 ? "" : stderr.text.split("\n").filter((l) => /Permission denied|not allowed/.test(l)).slice(0, 3).map((l) => l.replace(dir, ".")).join("\n");
    if (denied) out += `\n! ${denied.split("\n")[0].replace(/^\S+: /, "")}\n${denied}\n`;
    const pages = out.match(/Output written on .*?\((\d+) pages?/)?.[1];
    // A compile succeeded when TeX wrote a PDF without errors, whatever latexmk's exit code says: a helper tool
    // (BibTeX with no citations yet, a missing .bib) can fail on its own, which is a warning, as in Overleaf
    const texFailed = /^(!|\.\/.+?:\d+: )/m.test(out);
    const ok = code === 0 || (code !== null && !!pages && !texFailed);
    let warnings: string | undefined;
    if (code !== 0 && code !== null) {
      const blg = await readFile(join(dir, `${parse(mainFile).name}.blg`), "utf8").catch(() => "");
      const msgs = blg.split("\n").filter((l) => /couldn't open|I found no|missing a field name|error message|Illegal|Sorry|ERROR - /i.test(l)).slice(0, 6);
      const tool = msgs.length ? `Bibliography tool messages:\n${msgs.join("\n")}` : "";
      if (ok) warnings = tool || undefined;
      else {
        // An error inside the generated .bbl is the bibliography's fault, not the file's: say what to do (the lines don't start like errors, so the first error stays the real one)
        if (/^\.\/[^:\n]+\.bbl:\d+: /m.test(out)) out += "\nThe bibliography is empty or broken: cite something with \\cite{…} (or \\nocite{*}), or remove \\bibliography and \\bibliographystyle.\n";
        if (tool) out += `\n${tool}\n`;
      }
    }
    return { ok, log: out, timedOut: code === null, pages: pages ? Number(pages) : null, warnings };
  } finally {
    running--;
    waiting.shift()?.();
  }
}

/** Where in the source a click on the PDF points: the file (relative to the project) and line, from SyncTeX, run in the same sandbox as the compile */
export async function sourceAt(id: string, page: number, x: number, y: number): Promise<{ file: string; line: number } | null> {
  const [project] = await db.select({ mainFile: projects.mainFile, type: projects.type }).from(projects).where(eq(projects.id, id));
  if (project?.type !== "latex" || !project.mainFile) return null;
  const dir = projectDir(id);
  const pdf = `${parse(project.mainFile).name}.pdf`;
  const out = { text: "" };
  const code = await runSandboxed(dir, ["synctex", "edit", "-o", `${page}:${x}:${y}:${pdf}`], {
    timeout: 5000, env: { PATH: process.env.PATH, HOME: dir, TMPDIR: dir }, memory: 512 * 2 ** 20, stdout: out,
  });
  if (code !== 0) return null;
  const input = out.text.match(/^Input:(.+)$/m)?.[1]?.trim();
  const line = Number(out.text.match(/^Line:(\d+)$/m)?.[1]);
  if (!input || !(line > 0)) return null;
  const file = safePath((input.startsWith(dir) ? input.slice(dir.length) : input).replace(/^\/+/, "").replace(/^(\.\/)+/, ""));
  return file ? { file, line } : null;
}

/** A compile can write anything into its output; only a real PDF goes on to the preview and the thumbnail */
async function isPdf(file: string) {
  const fd = await open(file, "r").catch(() => null);
  if (!fd) return false;
  try {
    const head = Buffer.alloc(5);
    await fd.read(head, 0, 5, 0);
    return head.toString("latin1") === "%PDF-";
  } finally {
    await fd.close();
  }
}

type FileEntry = Y.Text | { blob: string; size: number };
export type Build = { version: number; ok: boolean; log?: string; warnings?: string };
export type CompileMessage = { type: "compiling" } | ({ type: "compiled" } & Build);
type Notify = (msg: CompileMessage) => void;
type Reason = "edit" | "open" | "recompile";
type State = { timer?: NodeJS.Timeout; running: boolean; again?: { reason: Reason; by?: string; clean?: boolean }; last?: Build };
const states = new Map<string, State>();
const stateOf = (id: string) => states.get(id) ?? states.set(id, { running: false }).get(id)!;

export const lastBuild = (id: string) => states.get(id)?.last;
export const isCompiling = (id: string) => states.get(id)?.running ?? false;

/** Compile in a second, unless more edits arrive first */
export function scheduleCompile(id: string, doc: Y.Doc, notify: Notify, by?: string) {
  const s = stateOf(id);
  clearTimeout(s.timer);
  s.timer = setTimeout(() => compileNow(id, doc, notify, "edit", by), 1000);
}

/** What a compile left in the folder (aux files, caches) goes; the sources are written again, uploads copied again, the last PDF stays until a new one replaces it */
async function cleanFolder(id: string, dir: string) {
  for (const name of await readdir(dir).catch(() => [] as string[])) if (name !== ".typewrit") await rm(join(dir, name), { recursive: true, force: true });
  await rm(manifestPath(id), { force: true });
}

/** Compile now; if one is already running, once more right after it. `clean` empties the build folder first ("Clear cache and recompile") */
export async function compileNow(id: string, doc: Y.Doc, notify: Notify, reason: Reason, by?: string, clean = false) {
  const s = stateOf(id);
  clearTimeout(s.timer);
  if (s.running) return void (s.again = { reason, by, clean: clean || s.again?.clean });
  s.running = true;
  notify({ type: "compiling" });
  try {
    const [project] = await db.select().from(projects).where(eq(projects.id, id));
    if (!project || project.type !== "latex" || !project.mainFile) return;
    const dir = projectDir(id);
    const files = doc.getMap<FileEntry>("files");
    if (clean) await cleanFolder(id, dir);
    await writeFiles(id, dir, files);

    const startedAt = new Date();
    const result = files.has(project.mainFile)
      ? await latexmk(dir, project.mainFile, project.engine ?? "pdflatex")
      : { ok: false, log: `The main file ${project.mainFile} is missing.`, timedOut: false, pages: null };
    const durationMs = Date.now() - startedAt.getTime();

    const built = join(dir, `${parse(project.mainFile).name}.pdf`);
    if (result.ok && !(await isPdf(built))) Object.assign(result, { ok: false, log: "The compile did not produce a PDF." });
    if (result.ok) {
      await mkdir(dirname(pdfPath(id)), { recursive: true });
      await copyFile(built, pdfPath(id));
      requestThumbnail(id);
    }
    s.last = { version: (s.last?.version ?? 0) + 1, ok: result.ok, ...(result.ok ? (result.warnings ? { warnings: result.warnings } : {}) : { log: result.log }) };
    notify({ type: "compiled", ...s.last });
    await db.insert(compiles).values({
      projectId: id, userId: by ?? null, reason, engine: project.engine ?? "pdflatex",
      startedAt, durationMs, ok: result.ok, timedOut: result.timedOut, pages: result.pages,
    }).catch((e) => log.error("compiles insert", errorFields(e)));
  } catch (e) {
    log.error("compile failed", errorFields(e));
  } finally {
    s.running = false;
    const again = s.again;
    s.again = undefined;
    if (again) compileNow(id, doc, notify, again.reason, again.by, again.clean);
  }
}

// Text from the document, uploads from their blob (copied only when changed); files gone from the document are deleted
async function writeFiles(id: string, dir: string, files: Y.Map<FileEntry>) {
  const before: Record<string, string> = JSON.parse(await readFile(manifestPath(id), "utf8").catch(() => "{}"));
  const now: Record<string, string> = {};
  for (const [path, file] of files) {
    const p = safePath(path);
    if (!p) continue;
    await mkdir(dirname(join(dir, p)), { recursive: true });
    if (file instanceof Y.Text) {
      await writeFile(join(dir, p), file.toString());
      now[p] = "text";
    } else if (/^[0-9a-f]{64}$/.test(file?.blob)) {
      if (before[p] !== file.blob) await copyFile(blobPath(id, file.blob), join(dir, p)).catch(() => {});
      now[p] = file.blob;
    }
  }
  // A compile can write this file, so its paths are checked again
  for (const p of Object.keys(before)) if (!(p in now) && safePath(p) === p) await rm(join(dir, p), { force: true });
  await mkdir(dirname(manifestPath(id)), { recursive: true });
  await writeFile(manifestPath(id), JSON.stringify(now));
}
