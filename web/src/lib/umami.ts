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

const referrer = (() => {
  try { return document.referrer && new URL(document.referrer).origin !== location.origin ? document.referrer : ''; }
  catch { return ''; }
})();

let last = '';
export async function trackPage(route: string) {
  if (!config.umami || route === last) return;
  last = route;
  await load(config.umami.url, config.umami.websiteId);
  window.umami?.track((props) => ({ ...props, url: route, title: `typewrit ${route}`, referrer }));
}
