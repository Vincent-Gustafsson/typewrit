// Is this browser too old for parts of typewrit? A feature check, never the user agent.
// The baseline is Uint8Array.prototype.toHex (Chrome 140): newer libraries use it. Raising the baseline = changing this one line.
export const outdatedBrowser = () => typeof Uint8Array !== 'undefined' && !('toHex' in Uint8Array.prototype);

const KEY = 'typewrit-outdated-ok';
export function noticeDismissed() {
  try { return sessionStorage.getItem(KEY) === '1'; } catch { return false; }
}
export function dismissNotice() {
  try { sessionStorage.setItem(KEY, '1'); } catch { /* private mode: it comes back next page load */ }
}
