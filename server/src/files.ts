import { join, posix } from "node:path";

const root = process.env.PROJECTS_DIR ?? "/data/projects";

export const projectsRoot = root;

export const projectDir = (id: string) => join(root, id);
// Uploads by the SHA-256 of their content; the Yjs document only refers to them
export const blobPath = (id: string, blob: string) => join(root, id, ".typewrit", "blobs", blob);

/** A file path from the document, if it's relative and stays inside the project */
export function safePath(path: string) {
  const p = posix.normalize(path);
  return p && p !== "." && !p.startsWith("/") && !p.startsWith("..") && !p.startsWith(".typewrit") ? p : null;
}
// A template's uploads (a frozen copy, so deleting the file from the project doesn't break the template)
export const templateBlobPath = (id: string, blob: string) => join(root, ".templates", id, blob);
export const templateThumbPath = (id: string) => join(root, ".templates", id, "thumb.png");
export const templateDir = (id: string) => join(root, ".templates", id);
// The last PDF that compiled; a failed compile leaves it, so the preview keeps it
export const pdfPath = (id: string) => join(root, id, ".typewrit", "output.pdf");
// The first page as a small PNG, shared by everyone in the project
export const thumbPath = (id: string) => join(root, id, ".typewrit", "thumb.png");
// Which files the last compile wrote, so files removed from the document go too
export const manifestPath = (id: string) => join(root, id, ".typewrit", "files.json");
// Downloaded things that can be fetched again (Typst packages and fonts)
export const cachePath = (file: string) => join(root, ".cache", file);
