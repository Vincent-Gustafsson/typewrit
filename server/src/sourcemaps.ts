// Turns a minified browser stack (https://typewrit.app/_app/immutable/chunks/6.C_8Uj_QT.js:1:94942) into source files and lines,
// using the .map files the web image ships next to its scripts. Only paths under /_app/immutable/ are ever fetched, from WEB_URL.
import { TraceMap, originalPositionFor } from "@jridgewell/trace-mapping";

const webUrl = (process.env.WEB_URL ?? process.env.APP_URL ?? "").replace(/\/$/, "");
const allowed = /^\/_app\/immutable\/[\w./-]+\.js$/;
const maps = new Map<string, TraceMap | null>();

async function mapFor(path: string) {
  if (maps.has(path)) return maps.get(path) ?? undefined;
  let map: TraceMap | null = null;
  try {
    const res = await fetch(`${webUrl}${path}.map`, { signal: AbortSignal.timeout(5000) });
    if (res.ok) map = new TraceMap(await res.text());
  } catch {
    // no map for this script (an old release, or the dev server): keep the raw line
  }
  if (maps.size >= 60) maps.delete(maps.keys().next().value!);
  maps.set(path, map);
  return map ?? undefined;
}

const nice = (source: string) => /(?:^|\/)(src\/.*|node_modules\/.*)$/.exec(source)?.[1] ?? source;

/** The stack with every frame from our scripts replaced by its original position; other lines stay as they are */
export async function resolveStack(stack: string) {
  if (!webUrl) return stack;
  const out: string[] = [];
  for (const line of stack.split("\n")) {
    const m = /(https?:\/\/[^\s)]+?\.js):(\d+):(\d+)/.exec(line);
    let path: string | undefined;
    try {
      path = m ? new URL(m[1]).pathname : undefined;
    } catch {
      // not a URL
    }
    const map = path && allowed.test(path) ? await mapFor(path) : undefined;
    const at = map && originalPositionFor(map, { line: Number(m![2]), column: Number(m![3]) - 1 });
    out.push(at?.source ? line.replace(m![0], `${nice(at.source)}:${at.line}:${(at.column ?? 0) + 1}${at.name ? ` (${at.name})` : ""}`) : line);
  }
  return out.join("\n");
}
