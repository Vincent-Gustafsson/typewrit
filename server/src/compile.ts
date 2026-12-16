// LaTeX compiles: the server writes its own copy of the files (from the Yjs document) to
// PROJECTS_DIR/<id>/ and runs latexmk there. Debounced after edits, never two at once per project.
import { spawn } from "node:child_process";
import { copyFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, parse } from "node:path";
import { eq } from "drizzle-orm";
import * as Y from "yjs";
import { db } from "./db/index.ts";
import { compiles, projects } from "./db/schema.ts";
import { blobPath, manifestPath, pdfPath, projectDir, safePath } from "./files.ts";
import { requestThumbnail } from "./thumbs.ts";
import { errorFields, log } from "./telemetry.ts";

const TIMEOUT = 20_000;
const engines: Record<string, string> = { pdflatex: "-pdf", xelatex: "-pdfxe", lualatex: "-pdflua" };

type Result = { ok: boolean; log: string; timedOut: boolean; pages: number | null };

// A guest's document (the demo) is untrusted: no shell escape, and TeX may only open files in the current folder (paranoid)
export async function latexmk(dir: string, mainFile: string, engine: string, guest = false): Promise<Result> {
  // -g: always run; otherwise latexmk can decide nothing changed (e.g. after a file was deleted) and repeat the old error
  const args = [engines[engine], "-g", "-interaction=nonstopmode", "-halt-on-error", "-file-line-error", ...(guest ? ["-no-shell-escape"] : []), mainFile];
  const code = await run("latexmk", args, dir, guest ? { timeout: 10_000, env: { ...process.env, openin_any: "p", openout_any: "p" } } : {});
  const log = await readFile(join(dir, `${parse(mainFile).name}.log`), "utf8").catch(() => (code === null ? "Timed out" : "Compile failed"));
  const pages = log.match(/Output written on .*?\((\d+) pages?/)?.[1];
  return { ok: code === 0, log, timedOut: code === null, pages: pages ? Number(pages) : null };
}

// Exit code, or null if it was killed. Its own process group, so the timeout also kills pdflatex, biber…
function run(cmd: string, args: string[], cwd: string, opts: { timeout?: number; env?: NodeJS.ProcessEnv } = {}): Promise<number | null> {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd, detached: true, stdio: "ignore", env: opts.env });
    let killed = false;
    const timer = setTimeout(() => { killed = true; process.kill(-child.pid!, "SIGKILL"); }, opts.timeout ?? TIMEOUT);
    child.on("error", () => resolve(-1));
    child.on("exit", (code) => {
      clearTimeout(timer);
      resolve(killed ? null : code);
    });
  });
}

type FileEntry = Y.Text | { blob: string; size: number };
export type Build = { version: number; ok: boolean; log?: string };
export type CompileMessage = { type: "compiling" } | ({ type: "compiled" } & Build);
type Notify = (msg: CompileMessage) => void;
type Reason = "edit" | "open" | "recompile";
type State = { timer?: NodeJS.Timeout; running: boolean; again?: { reason: Reason; by?: string }; last?: Build };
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

/** Compile now; if one is already running, once more right after it */
export async function compileNow(id: string, doc: Y.Doc, notify: Notify, reason: Reason, by?: string) {
  const s = stateOf(id);
  clearTimeout(s.timer);
  if (s.running) return void (s.again = { reason, by });
  s.running = true;
  notify({ type: "compiling" });
  try {
    const [project] = await db.select().from(projects).where(eq(projects.id, id));
    if (!project || project.type !== "latex" || !project.mainFile) return;
    const dir = projectDir(id);
    const files = doc.getMap<FileEntry>("files");
    await writeFiles(id, dir, files);

    const startedAt = new Date();
    const result = files.has(project.mainFile)
      ? await latexmk(dir, project.mainFile, project.engine ?? "pdflatex")
      : { ok: false, log: `The main file ${project.mainFile} is missing.`, timedOut: false, pages: null };
    const durationMs = Date.now() - startedAt.getTime();

    if (result.ok) {
      await mkdir(dirname(pdfPath(id)), { recursive: true });
      await copyFile(join(dir, `${parse(project.mainFile).name}.pdf`), pdfPath(id));
      requestThumbnail(id);
    }
    s.last = { version: (s.last?.version ?? 0) + 1, ok: result.ok, ...(result.ok ? {} : { log: result.log }) };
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
    if (again) compileNow(id, doc, notify, again.reason, again.by);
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
  for (const p of Object.keys(before)) if (!(p in now)) await rm(join(dir, p), { force: true });
  await mkdir(dirname(manifestPath(id)), { recursive: true });
  await writeFile(manifestPath(id), JSON.stringify(now));
}
