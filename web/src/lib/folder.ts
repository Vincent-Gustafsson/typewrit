// A dropped or picked folder, read in the browser and packed into a zip for the server's import
import { zipBytes } from './zip';

export type Dropped = { path: string; file: File };
export const MAX_FILES = 500;
export const MAX_BYTES = 50 * 1024 * 1024;
const ignored = new Set(['__MACOSX', '.git', '.DS_Store', 'node_modules', 'Thumbs.db']);

/** The entries of a drop. Call it straight in the drop handler: the browser empties the list after the first await */
export function dropEntries(dt: DataTransfer | null): FileSystemEntry[] {
  return [...(dt?.items ?? [])].map((i) => i.webkitGetAsEntry?.()).filter((e): e is FileSystemEntry => !!e);
}

const readAll = (reader: FileSystemDirectoryReader) =>
  new Promise<FileSystemEntry[]>((resolve, reject) => {
    const all: FileSystemEntry[] = [];
    const next = () => reader.readEntries((batch) => (batch.length ? (all.push(...batch), next()) : resolve(all)), reject);
    next();
  });

/** Every file under the entries with its path from the dropped level (`paper/chap/a.tex`) */
export async function walk(entries: FileSystemEntry[]): Promise<Dropped[]> {
  const out: Dropped[] = [];
  const visit = async (entry: FileSystemEntry, prefix: string) => {
    if (ignored.has(entry.name)) return;
    if (out.length > MAX_FILES) return;
    if (entry.isFile) {
      const file = await new Promise<File>((resolve, reject) => (entry as FileSystemFileEntry).file(resolve, reject));
      out.push({ path: prefix + entry.name, file });
    } else if (entry.isDirectory) {
      for (const child of await readAll((entry as FileSystemDirectoryEntry).createReader())) await visit(child, `${prefix}${entry.name}/`);
    }
  };
  for (const e of entries) await visit(e, '');
  if (out.length > MAX_FILES) throw new Error(`That's more than ${MAX_FILES} files. Zip the folder and drop the zip instead.`);
  return out;
}

/** The files of an <input webkitdirectory> */
export const picked = (files: FileList | null): Dropped[] =>
  [...(files ?? [])]
    .map((file) => ({ path: file.webkitRelativePath || file.name, file }))
    .filter((d) => !d.path.split('/').some((s) => ignored.has(s)));

/** The files as a zip (not compressed: the server unpacks it and applies its own limits) */
export async function pack(items: Dropped[]): Promise<Blob> {
  if (items.length > MAX_FILES) throw new Error(`That's more than ${MAX_FILES} files. Zip the folder and drop the zip instead.`);
  if (items.reduce((n, i) => n + i.file.size, 0) > MAX_BYTES) throw new Error("That's more than 50 MB. Zip the folder and drop the zip instead.");
  return zipBytes(await Promise.all(items.map(async (i) => [i.path, new Uint8Array(await i.file.arrayBuffer())] as [string, Uint8Array])));
}
