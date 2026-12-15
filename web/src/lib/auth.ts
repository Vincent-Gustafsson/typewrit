// The server logs in with Keycloak and keeps the tokens; the browser only has an HttpOnly session cookie
import { writable } from 'svelte/store';

export type Provider = 'google' | 'github' | 'dev';

export type Config = { devLogin: boolean; umami: { url: string; websiteId: string } | null };

export const config = writable<Config>({ devLogin: false, umami: null });

export async function loadConfig() {
  config.set(await (await fetch('/api/config')).json());
}

// Set for a minute by the server's login callback
export function takeJustLoggedIn() {
  const just = document.cookie.split('; ').includes('typewrit-just-in=1');
  if (just) document.cookie = 'typewrit-just-in=; Path=/; Max-Age=0';
  return just;
}

// Readable hint that this browser has an account, so the landing page doesn't flash before the home page
export function setMemberHint(member: boolean) {
  document.cookie = `typewrit-member=${member ? '1; Max-Age=31536000' : '; Max-Age=0'}; Path=/; SameSite=Lax`;
  document.documentElement.classList.toggle('member', member);
}

// Shown once on the landing page after deleting the account
export function takeGoodbye() {
  const goodbye = !!sessionStorage.getItem('typewrit-goodbye');
  sessionStorage.removeItem('typewrit-goodbye');
  return goodbye;
}

// Comes back to this page afterwards (e.g. an invite link), or to the page in ?return= (the login page reached from one)
export function loginWith(provider: Provider) {
  const back = new URLSearchParams(location.search).get('return') ?? location.pathname;
  location.assign(`/api/auth/login?${new URLSearchParams({ provider, return: back })}`);
}

export async function logout() {
  await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
  setMemberHint(false);
  location.assign('/');
}
