// Logs and error reports: JSON lines on stdout, and (when OPENOBSERVE_URL is set) the same records shipped to OpenObserve in batches.
// Nothing here may identify a person: ids and tokens are scrubbed from what is shipped, and no IP, user id or project id is ever added.
const url = process.env.OPENOBSERVE_URL; // e.g. http://openobserve:5080/api/default
const auth = process.env.OPENOBSERVE_AUTH; // user:password
const release = process.env.RELEASE ?? "dev";

type Fields = Record<string, string | number | boolean | null | undefined>;
type Level = "info" | "warn" | "error";
type Record_ = Record<string, unknown>;

const uuid = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const hash = /\b[0-9a-f]{32,}\b/gi;
const email = /[^\s@<>"']+@[^\s@<>"']+\.[a-z]{2,}/gi;
export const scrub = (s: string, max = 2000) => s.replace(uuid, "<id>").replace(hash, "<hash>").replace(email, "<email>").slice(0, max);

const queues: Record<string, Record_[]> = {};
const MAX_QUEUE = 1000;
let timer: NodeJS.Timeout | undefined;

async function flush() {
  timer = undefined;
  if (!url) return;
  for (const [stream, records] of Object.entries(queues)) {
    if (!records.length) continue;
    const batch = records.splice(0);
    await fetch(`${url}/${stream}/_json`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(auth ? { Authorization: `Basic ${Buffer.from(auth).toString("base64")}` } : {}) },
      body: JSON.stringify(batch),
      signal: AbortSignal.timeout(3000),
    }).catch(() => {}); // monitoring never breaks the app: a failed batch is dropped
  }
}

export function ship(stream: string, record: Record_) {
  if (!url) return;
  const q = (queues[stream] ??= []);
  if (q.length < MAX_QUEUE) q.push(record);
  if (q.length >= 100) void flush();
  else timer ??= setTimeout(flush, 2000);
}

export const flushLogs = flush;

function emit(level: Level, msg: string, fields: Fields = {}) {
  const line = { time: new Date().toISOString(), level, msg, ...fields };
  (level === "error" ? console.error : console.log)(JSON.stringify(line));
  const shipped: Record_ = { level, msg: scrub(msg), release };
  for (const [k, v] of Object.entries(fields)) shipped[k] = typeof v === "string" ? scrub(v, 4000) : v;
  ship("server", shipped);
}

export const log = {
  info: (msg: string, fields?: Fields) => emit("info", msg, fields),
  warn: (msg: string, fields?: Fields) => emit("warn", msg, fields),
  error: (msg: string, fields?: Fields) => emit("error", msg, fields),
};

/** An error as fields: message and stack */
export const errorFields = (e: unknown): Fields => (e instanceof Error ? { error: e.message, stack: e.stack } : { error: String(e) });
export { release };
