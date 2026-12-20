// Project thumbnails: one PNG per project, shared by everyone in it. LaTeX: the server turns page 1 of the
// PDF it just built into a small image with Ghostscript. Made at most every 10 s per project, one at a time.
import { copyFile, mkdir, mkdtemp, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "./db/index.ts";
import { projects } from "./db/schema.ts";
import { pdfPath, projectsRoot, thumbPath } from "./files.ts";
import { runSandboxed } from "./sandbox.ts";
import { errorFields, log } from "./telemetry.ts";

const MIN_GAP = 10_000;
const TIMEOUT = 10_000;
const DPI = 50; // an A4 page comes out about 410 px wide

const lastMade = new Map<string, number>();
const waiting = new Map<string, NodeJS.Timeout>();
let queue: Promise<unknown> = Promise.resolve();

/** After a successful compile; if one was made a moment ago, the latest state gets one later */
export function requestThumbnail(id: string) {
  if (waiting.has(id)) return;
  const wait = Math.max(0, (lastMade.get(id) ?? 0) + MIN_GAP - Date.now());
  waiting.set(id, setTimeout(() => {
    waiting.delete(id);
    queue = queue.then(() => makeThumbnail(id));
  }, wait));
}

// The PDF came out of someone's compile: Ghostscript reads it in the sandbox, in a folder of its own with only a copy of it
const workRoot = join(projectsRoot, ".thumbs");
await rm(workRoot, { recursive: true, force: true }).catch(() => {});

async function render(pdf: string, out: string) {
  await mkdir(workRoot, { recursive: true });
  const work = await mkdtemp(join(workRoot, "t-"));
  try {
    await copyFile(pdf, join(work, "in.pdf"));
    const args = ["gs", "-q", "-dNOPAUSE", "-dBATCH", "-dSAFER", "-sDEVICE=png16m", "-dFirstPage=1", "-dLastPage=1",
      "-dTextAlphaBits=4", "-dGraphicsAlphaBits=4", `-r${DPI}`, "-sOutputFile=out.png", "in.pdf"];
    const code = await runSandboxed(work, args, { timeout: TIMEOUT, memory: 512 * 2 ** 20, fileSize: 20 * 2 ** 20 });
    if (code !== 0) throw new Error(`gs exit ${code}`);
    await copyFile(join(work, "out.png"), out);
  } finally {
    await rm(work, { recursive: true, force: true }).catch(() => {});
  }
}

async function makeThumbnail(id: string) {
  try {
    lastMade.set(id, Date.now());
    const tmp = `${thumbPath(id)}.tmp`;
    await mkdir(dirname(thumbPath(id)), { recursive: true });
    await render(pdfPath(id), tmp);
    await rename(tmp, thumbPath(id));
    await db.update(projects).set({ thumbAt: new Date() }).where(eq(projects.id, id));
  } catch (e) {
    // The project was deleted while its thumbnail was being made: nothing to report
    if ((e as { code?: string }).code === "ENOENT") return;
    log.error("thumbnail failed", errorFields(e));
  }
}

/** One that is waiting for its turn is made now (a template is about to copy it) */
export async function thumbnailNow(id: string) {
  const timer = waiting.get(id);
  if (!timer) return;
  clearTimeout(timer);
  waiting.delete(id);
  await (queue = queue.then(() => makeThumbnail(id)));
}

/** A thumbnail the browser drew (Typst); at most one per project every 3 s, unless it is needed right now */
export async function storeThumbnail(id: string, png: Uint8Array, force = false) {
  const now = Date.now();
  if (!force && now - (lastMade.get(id) ?? 0) < 3_000) return false;
  lastMade.set(id, now);
  await mkdir(dirname(thumbPath(id)), { recursive: true });
  await writeFile(`${thumbPath(id)}.tmp`, png);
  await rename(`${thumbPath(id)}.tmp`, thumbPath(id));
  await db.update(projects).set({ thumbAt: new Date() }).where(eq(projects.id, id));
  return true;
}

/** LaTeX projects that already have a PDF but no thumbnail (made before thumbnails existed) */
export async function backfillThumbnails() {
  const rows = await db.select({ id: projects.id }).from(projects).where(and(eq(projects.type, "latex"), isNull(projects.thumbAt)));
  for (const { id } of rows) {
    if (await stat(pdfPath(id)).then(() => true, () => false)) queue = queue.then(() => makeThumbnail(id));
  }
}
