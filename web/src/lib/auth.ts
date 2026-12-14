// The server logs in with Keycloak and keeps the tokens; the browser only has an HttpOnly session cookie

export type Provider = 'google' | 'github' | 'dev';

export const config: { devLogin: boolean; umami: { url: string; websiteId: string } | null } =
  await (await fetch('/api/config')).json();

// Set for a minute by the server's login callback
export const justLoggedIn = document.cookie.split('; ').includes('typewrit-just-in=1');
if (justLoggedIn) document.cookie = 'typewrit-just-in=; Path=/; Max-Age=0';

// Comes back to this page afterwards (e.g. an invite link)
export const loginWith = (provider: Provider) =>
  location.assign(`/api/auth/login?${new URLSearchParams({ provider, return: location.pathname })}`);

export async function logout() {
  await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
  location.assign('/');
}
