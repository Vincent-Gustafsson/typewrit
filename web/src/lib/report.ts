// Tells the server when the app breaks in someone's browser (POST /api/errors, which strips ids and relays it to our own logs).
// No cookie, no storage, no user or project id: a message, a stack, the route pattern (/p/:id), the part of the app and the release.
import { page } from '$app/state';

const release: string = import.meta.env.VITE_RELEASE ?? 'dev';
const MAX_PER_PAGE_LOAD = 10;
const seen = new Set<string>();
let sent = 0;

const routePattern = () => (page.route.id ?? 'unmatched').replace(/\[(\w+)\]/g, ':$1');

// Not ours: extensions, cross-origin scripts, and browser noise nobody can act on
const ignored = (message: string, stack: string) =>
  /^Script error\.?$/.test(message) ||
  /ResizeObserver loop/.test(message) ||
  /(chrome|moz|safari-web)-extension:\/\//.test(stack) ||
  /AbortError|The user aborted a request/.test(message);

export function reportError(error: unknown, part?: string, kind: 'error' | 'unhandledrejection' | 'caught' = 'caught') {
  if (typeof window === 'undefined') return;
  const e = error instanceof Error ? error : new Error(typeof error === 'string' ? error : `non-error thrown: ${safe(error)}`);
  const stack = e.stack ?? '';
  if (ignored(e.message, stack)) return;
  const key = `${e.message}|${stack.split('\n')[1] ?? ''}`;
  if (seen.has(key) || sent >= MAX_PER_PAGE_LOAD) return;
  seen.add(key);
  sent++;
  fetch('/api/errors', {
    method: 'POST',
    keepalive: true,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: e.message, stack, part, route: routePattern(), release, kind }),
  }).catch(() => {});
}

const safe = (v: unknown) => {
  try {
    return JSON.stringify(v)?.slice(0, 200);
  } catch {
    return String(v).slice(0, 200);
  }
};

export function installErrorReporter() {
  window.addEventListener('error', (ev) => {
    if (ev.target !== window) return; // a failed image or script tag, not a thrown error
    reportError(ev.error ?? ev.message, undefined, 'error');
  });
  window.addEventListener('unhandledrejection', (ev) => reportError(ev.reason, undefined, 'unhandledrejection'));
}
