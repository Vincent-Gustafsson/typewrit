import { crc32, inflateRaw } from "node:zlib";
import { promisify } from "node:util";
import { safePath } from "./files.ts";

const inflate = promisify(inflateRaw);

// Every zip is untrusted: the limits are checked on the bytes actually produced, never on the sizes the zip declares
export const MAX_ZIP = 50 * 1024 * 1024;
export const MAX_UNPACKED = 100 * 1024 * 1024;
export const MAX_FILES = 500;
export const MAX_FILE = 20 * 1024 * 1024;
const MAX_ENTRIES = 5000;
const MAX_TEXT = 2 * 1024 * 1024;

export class ZipError extends Error {
  status: 400 | 413;
  constructor(message: string, status: 400 | 413 = 400) {
    super(message);
    this.status = status;
  }
}

export type Unpacked = { path: string; data: Buffer; text?: string };
export type Skipped = { path: string; reason: string };

const textual = /\.(tex|bib|sty|cls|bst|ltx|dtx|typ|txt|md|markdown|csv|dat|tsv|json|ya?ml|tikz|pgf|toml|xml)$/i;
const ignored = new Set(["__MACOSX", ".git", ".DS_Store", "node_modules", "Thumbs.db"]);

function nameOf(raw: Buffer, flags: number) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(raw);
  } catch {
    if (flags & 0x800) throw new ZipError("the zip has a file name that is not valid");
    return raw.toString("latin1");
  }
}

/** The files of a zip: text files (UTF-8, textual extension, not huge) come with their text, the rest are bytes */
export async function unzip(buf: Buffer, stripWrapper = true): Promise<{ files: Unpacked[]; skipped: Skipped[] }> {
  if (buf.length > MAX_ZIP) throw new ZipError("the zip can be at most 50 MB", 413);
  // The end of central directory record, searched from the back (a comment may follow it)
  let end = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 0xffff); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { end = i; break; }
  }
  if (end < 0) throw new ZipError("this doesn't look like a zip file");
  const count = buf.readUInt16LE(end + 10);
  const dirSize = buf.readUInt32LE(end + 12);
  let at = buf.readUInt32LE(end + 16);
  if (count === 0xffff || dirSize === 0xffffffff || at === 0xffffffff) throw new ZipError("zips this big (zip64) aren't supported");
  if (count > MAX_ENTRIES) throw new ZipError("the zip has too many entries", 413);
  if (at + dirSize > end) throw new ZipError("the zip is damaged");

  type Entry = { name: string; method: number; crc: number; packed: number; offset: number };
  const entries: Entry[] = [];
  const skipped: Skipped[] = [];
  for (let n = 0; n < count; n++) {
    if (at + 46 > buf.length || buf.readUInt32LE(at) !== 0x02014b50) throw new ZipError("the zip is damaged");
    const made = buf.readUInt16LE(at + 4) >> 8;
    const flags = buf.readUInt16LE(at + 8);
    const method = buf.readUInt16LE(at + 10);
    const crc = buf.readUInt32LE(at + 16);
    const packed = buf.readUInt32LE(at + 20);
    const nameLen = buf.readUInt16LE(at + 28);
    const extraLen = buf.readUInt16LE(at + 30);
    const commentLen = buf.readUInt16LE(at + 32);
    const attrs = buf.readUInt32LE(at + 38);
    const offset = buf.readUInt32LE(at + 42);
    if (at + 46 + nameLen > buf.length) throw new ZipError("the zip is damaged");
    const name = nameOf(buf.subarray(at + 46, at + 46 + nameLen), flags).replaceAll("\\", "/");
    at += 46 + nameLen + extraLen + commentLen;
    if (name.endsWith("/")) continue;
    if (flags & 1) { skipped.push({ path: name, reason: "encrypted" }); continue; }
    if (made === 3 && ((attrs >>> 16) & 0xf000) === 0xa000) { skipped.push({ path: name, reason: "a link" }); continue; }
    entries.push({ name, method, crc, packed, offset });
  }

  // Drop what never belongs in a project, then the one folder an export is wrapped in
  const kept = entries.filter((e) => !e.name.split("/").some((s) => ignored.has(s)));
  const first = kept[0]?.name.split("/")[0];
  const wrapped = stripWrapper && !!first && kept.every((e) => e.name.includes("/") && e.name.split("/")[0] === first);
  if (kept.length > MAX_FILES) throw new ZipError(`the zip has more than ${MAX_FILES} files`, 413);

  const files: Unpacked[] = [];
  const seen = new Set<string>();
  let total = 0;
  for (const e of kept) {
    const path = safePath(wrapped ? e.name.slice(first!.length + 1) : e.name);
    if (!path || path.length > 200 || path.endsWith("/")) { skipped.push({ path: e.name, reason: "not a usable path" }); continue; }
    if (seen.has(path)) { skipped.push({ path, reason: "appears twice" }); continue; }
    seen.add(path);
    if (e.offset + 30 > buf.length || buf.readUInt32LE(e.offset) !== 0x04034b50) throw new ZipError("the zip is damaged");
    const start = e.offset + 30 + buf.readUInt16LE(e.offset + 26) + buf.readUInt16LE(e.offset + 28);
    if (start + e.packed > buf.length) throw new ZipError("the zip is damaged");
    const packed = buf.subarray(start, start + e.packed);
    const room = Math.min(MAX_FILE, MAX_UNPACKED - total);
    let data: Buffer;
    try {
      if (e.method === 0) data = Buffer.from(packed);
      else if (e.method === 8) data = await inflate(packed, { maxOutputLength: room + 1 });
      else { skipped.push({ path, reason: "unsupported compression" }); continue; }
    } catch (err) {
      if ((err as { code?: string }).code === "ERR_BUFFER_TOO_LARGE" || err instanceof RangeError) {
        if (room < MAX_FILE) throw new ZipError("the zip unpacks to more than 100 MB", 413);
        skipped.push({ path, reason: "over 20 MB" });
        continue;
      }
      throw new ZipError("the zip is damaged");
    }
    if (data.length > room) {
      if (room < MAX_FILE) throw new ZipError("the zip unpacks to more than 100 MB", 413);
      skipped.push({ path, reason: "over 20 MB" });
      continue;
    }
    if (crc32(data) !== e.crc) throw new ZipError("the zip is damaged");
    total += data.length;
    let text: string | undefined;
    if (textual.test(path) && data.length <= MAX_TEXT) {
      try {
        text = new TextDecoder("utf-8", { fatal: true }).decode(data);
      } catch {}
    }
    files.push({ path, data, text });
  }
  return { files, skipped };
}

/** What a set of imported files is: the project type and its main file, or why it can't be told */
export function classify(files: Unpacked[]): { type: "latex" | "typst" | "markdown"; mainFile: string | null; engine: "pdflatex" | "xelatex" | null } | null {
  const byDepth = (a: Unpacked, b: Unpacked) => a.path.split("/").length - b.path.split("/").length || a.path.length - b.path.length;
  const ext = (x: string) => files.filter((f) => f.path.toLowerCase().endsWith(x)).sort(byDepth);
  const tex = ext(".tex");
  if (tex.length) {
    const main = tex.find((f) => f.path === "main.tex") ?? tex.find((f) => f.text && /\\documentclass/.test(f.text)) ?? tex[0];
    // fontspec and unicode-math need XeTeX or LuaTeX
    const engine = main.text && /\\usepackage(\[[^\]]*\])?\{(fontspec|unicode-math)\}/.test(main.text) ? ("xelatex" as const) : ("pdflatex" as const);
    return { type: "latex", mainFile: main.path, engine };
  }
  const typ = ext(".typ");
  if (typ.length) return { type: "typst", mainFile: typ.find((f) => f.path === "main.typ")?.path ?? typ[0].path, engine: null };
  if (ext(".md").length || ext(".markdown").length) return { type: "markdown", mainFile: null, engine: null };
  return null;
}
