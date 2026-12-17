import { Hono } from "hono";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { cachePath } from "./files.ts";

// Typst packages and fonts, cached on disk so browsers never contact third parties
const FONTS = "https://cdn.jsdelivr.net/gh/typst/typst-assets@v0.15.0/files/fonts/";
const PACKAGES = "https://packages.typst.org/preview/";
const fontName = /^(DejaVuSansMono(-Bold|-BoldOblique|-Oblique)?\.ttf|LibertinusSerif-(Regular|Bold|BoldItalic|Italic|Semibold|SemiboldItalic)\.otf|NewCM10-(Regular|Bold|BoldItalic|Italic)\.otf|NewCMMath-(Regular|Bold|Book)\.otf)$/;
const packageName = /^[a-z0-9][a-z0-9-]*-\d+\.\d+\.\d+\.tar\.gz$/;

const pending = new Map<string, Promise<Buffer | null>>();

async function cached(file: string, url: string): Promise<Buffer | null> {
  const path = cachePath(file);
  const hit = await readFile(path).catch(() => null);
  if (hit) return hit;
  let p = pending.get(path);
  if (!p) {
    p = (async () => {
      const res = await fetch(url);
      if (!res.ok) return null;
      const bytes = Buffer.from(await res.arrayBuffer());
      await mkdir(dirname(path), { recursive: true });
      await writeFile(`${path}.part`, bytes);
      await rename(`${path}.part`, path);
      return bytes;
    })().finally(() => pending.delete(path));
    pending.set(path, p);
  }
  return p;
}

const send = (bytes: Buffer | null, type: string) =>
  bytes
    ? new Response(new Uint8Array(bytes), { headers: { "Content-Type": type, "Cache-Control": "private, max-age=31536000, immutable" } })
    : new Response("not found", { status: 404 });

// Open to everyone (the guest demo needs them): fonts are a fixed list, and guests get only packages already in the cache, never an upstream fetch
export const typstFontsApi = new Hono()
  .get("/fonts/:name", async (c) => {
    const name = c.req.param("name");
    if (!fontName.test(name)) return c.text("not found", 404);
    return send(await cached(`typst/fonts/${name}`, FONTS + name).catch(() => null), "font/otf");
  })
  .get("/guest/packages/preview/:file", async (c) => {
    const file = c.req.param("file");
    if (!packageName.test(file)) return c.text("not found", 404);
    return send(await readFile(cachePath(`typst/packages/preview/${file}`)).catch(() => null), "application/gzip");
  });

export const typstApi = new Hono()
  .get("/packages/preview/:file", async (c) => {
    const file = c.req.param("file");
    if (!packageName.test(file)) return c.text("not found", 404);
    return send(await cached(`typst/packages/preview/${file}`, PACKAGES + file).catch(() => null), "application/gzip");
  });
