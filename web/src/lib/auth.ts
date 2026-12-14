import { UserManager, type User } from 'oidc-client-ts';

export type Provider = 'google' | 'github' | 'facebook' | 'dev';

// From the server (env), so one build works with any Keycloak: same origin in dev, auth.typewrit.app in production
export const config: {
  issuer: string; clientId: string; devLogin: boolean;
  umami: { url: string; websiteId: string } | null;
} = await (await fetch('/api/config')).json();

export const auth = new UserManager({
  authority: config.issuer,
  client_id: config.clientId,
  redirect_uri: `${location.origin}/callback`,
  post_logout_redirect_uri: `${location.origin}/`,
  scope: 'openid profile email',
  automaticSilentRenew: true,
});

export let justLoggedIn = false;

// The logged-in user, or null. Finishes the login when this page load is Keycloak's redirect back.
export async function currentUser(): Promise<User | null> {
  if (location.pathname === '/callback') {
    const user = await auth.signinRedirectCallback();
    justLoggedIn = true;
    history.replaceState(null, '', (user.state as string | undefined) ?? '/');
    return user;
  }
  const user = await auth.getUser();
  if (!user?.expired) return user;
  return auth.signinSilent().catch(() => null);
}

// kc_idp_hint: Keycloak goes straight to the provider and never shows a page of its own
export const loginWith = (provider: Provider) =>
  auth.signinRedirect({ state: location.pathname, extraQueryParams: { kc_idp_hint: provider } });

export const logout = () => auth.signoutRedirect();

export async function getToken(): Promise<string> {
  const user = await currentUser();
  if (!user) throw new Error('not logged in');
  return user.access_token;
}
