// Running programs on untrusted input (LaTeX compiles, Ghostscript on their PDFs) inside sandbox.py.
import { spawn } from "node:child_process";
import { readdir, rm, stat, statfs } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("./sandbox.py", import.meta.url));

// A compile may not eat more of the volume than this while it runs (free space and inodes, checked 4 times a second)
const MAX_DISK = 2 ** 30;
const MAX_INODES = 50_000;

export const UNAVAILABLE = 125;
export const DISK = -2;

type Options = { timeout: number; env?: NodeJS.ProcessEnv; readonly?: string[]; writable?: string[]; memory?: number; fileSize?: number };

/** Exit code; null if it timed out, DISK if it wrote too much, UNAVAILABLE if the kernel can't confine it */
export async function runSandboxed(work: string, command: string[], o: Options): Promise<number | null> {
  const args = [script, work, (o.readonly ?? []).join(":"), (o.writable ?? []).join(":"),
    String(o.memory ?? 1536 * 2 ** 20), String(o.fileSize ?? 256 * 2 ** 20), ...command];
  const env = o.env ?? { PATH: process.env.PATH, HOME: work, TMPDIR: work };
  return run("python3", args, work, { timeout: o.timeout, env, watchDisk: true });
}

/** Exit code, or null if it was killed. Its own process group, so a kill also gets pdflatex, biber… */
export function run(cmd: string, args: string[], cwd: string, o: { timeout: number; env?: NodeJS.ProcessEnv; watchDisk?: boolean }): Promise<number | null> {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd, detached: true, stdio: "ignore", env: o.env });
    let reason: "time" | "disk" | undefined;
    const kill = (why: "time" | "disk") => { reason ??= why; try { process.kill(-child.pid!, "SIGKILL"); } catch {} };
    const timer = setTimeout(() => kill("time"), o.timeout);
    let start: { space: number; inodes: number } | undefined;
    const watch = o.watchDisk ? setInterval(async () => {
      const s = await statfs(cwd).catch(() => null);
      if (!s) return;
      const now = { space: s.bavail * s.bsize, inodes: s.ffree };
      start ??= now;
      if (start.space - now.space > MAX_DISK || start.inodes - now.inodes > MAX_INODES) kill("disk");
    }, 250) : undefined;
    if (o.watchDisk) statfs(cwd).then((s) => { start ??= { space: s.bavail * s.bsize, inodes: s.ffree }; }, () => {});
    child.on("error", () => resolve(-1));
    child.on("exit", (code) => {
      clearTimeout(timer);
      clearInterval(watch);
      resolve(reason === "time" ? null : reason === "disk" ? DISK : code);
    });
  });
}

/** Empties a build folder that has grown too big (everything but `keep`); true if it did */
export async function trimFolder(dir: string, keep: string, maxBytes = MAX_DISK, maxFiles = 20_000): Promise<boolean> {
  let bytes = 0, files = 0;
  const walk = async (d: string): Promise<boolean> => {
    for (const e of await readdir(d, { withFileTypes: true }).catch(() => [])) {
      if (d === dir && e.name === keep) continue;
      const p = join(d, e.name);
      if (e.isDirectory()) { if (await walk(p)) return true; }
      else bytes += (await stat(p).catch(() => null))?.size ?? 0;
      if (++files > maxFiles || bytes > maxBytes) return true;
    }
    return false;
  };
  if (!(await walk(dir))) return false;
  for (const e of await readdir(dir)) if (e !== keep) await rm(join(dir, e), { recursive: true, force: true });
  return true;
}
