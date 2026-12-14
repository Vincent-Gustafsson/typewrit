import { get } from 'svelte/store';
import { config } from './auth';

// Visit analytics with our own Umami: anonymous, no cookies, nothing sent with Do Not Track on.
// Pages are reported by route (/p/:id), never by their real address, and only outside referrers are kept.

type Payload = Record<string, unknown>;
declare global {
  interface Window { umami?: { track(payload: (props: Payload) => Payload): void } }
}

let loaded: Promise<void> | undefined;
function load(url: string, websiteId: string) {
  loaded ??= new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = `${url}/script.js`;
    script.dataset.websiteId = websiteId;
    script.dataset.autoTrack = 'false';
    script.dataset.doNotTrack = 'true';
    script.onload = script.onerror = () => resolve(); // blocked by an ad blocker: nothing is counted
    document.head.append(script);
  });
  return loaded;
}

// Only the first page of a visit has an outside referrer
function takeReferrer() {
  try { return document.referrer && new URL(document.referrer).origin !== location.origin ? document.referrer : ''; }
  catch { return ''; }
}
let referrer: string | undefined;

let last = '';
export async function trackPage(route: string) {
  const umami = get(config).umami;
  if (!umami || route === last) return;
  last = route;
  await load(umami.url, umami.websiteId);
  referrer ??= takeReferrer();
  const sent = referrer;
  referrer = '';
  window.umami?.track((props) => ({ ...props, url: route, title: `typewrit ${route}`, referrer: sent }));
}

/** An anonymous event, e.g. a call-to-action click; never with ids */
export async function trackEvent(name: string, data?: Record<string, string>) {
  const umami = get(config).umami;
  if (!umami) return;
  await load(umami.url, umami.websiteId);
  window.umami?.track((props) => ({ ...props, url: last || props.url, name, data }));
}
