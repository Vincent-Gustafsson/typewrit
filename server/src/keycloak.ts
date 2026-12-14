// Keycloak's admin API, as the client typewrit-server (service account with realm-management manage-users and view-users).
// Without KEYCLOAK_URL and KEYCLOAK_CLIENT_SECRET it's off: deleting an account then leaves the Keycloak user.

const base = process.env.KEYCLOAK_URL?.replace(/\/$/, "");
const realm = process.env.KEYCLOAK_REALM ?? "typewrit";
const clientId = process.env.KEYCLOAK_CLIENT_ID ?? "typewrit-server";
const secret = process.env.KEYCLOAK_CLIENT_SECRET;

export const keycloakAdmin = !!(base && secret);

let token: { value: string; until: number } | undefined;
async function accessToken() {
  if (token && token.until > Date.now()) return token.value;
  const res = await fetch(`${base}/realms/${realm}/protocol/openid-connect/token`, {
    method: "POST",
    body: new URLSearchParams({ grant_type: "client_credentials", client_id: clientId, client_secret: secret! }),
  });
  if (!res.ok) throw new Error(`Keycloak token: ${res.status}`);
  const body = (await res.json()) as { access_token: string; expires_in: number };
  token = { value: body.access_token, until: Date.now() + (body.expires_in - 30) * 1000 };
  return token.value;
}

async function call(method: string, path: string) {
  const res = await fetch(`${base}/admin/realms/${realm}${path}`, { method, headers: { Authorization: `Bearer ${await accessToken()}` } });
  if (!res.ok && res.status !== 404) throw new Error(`Keycloak ${method} ${path.split("?")[0]}: ${res.status}`);
  return res;
}

/** Deletes the Keycloak user (our user id is their id); true if it's gone, false if Keycloak admin is off */
export async function deleteKeycloakUser(id: string) {
  if (!keycloakAdmin) return false;
  await call("DELETE", `/users/${encodeURIComponent(id)}`);
  return true;
}

export type KeycloakUser = { id: string; username: string; createdTimestamp: number };

/** Every user who came through a provider (google.…, github.…, facebook.…, dev.…), page by page */
export async function providerUsers() {
  const all: KeycloakUser[] = [];
  for (let first = 0; ; first += 100) {
    const page = (await (await call("GET", `/users?briefRepresentation=true&first=${first}&max=100`)).json()) as KeycloakUser[];
    all.push(...page.filter((u) => /^(google|github|facebook|dev)\./.test(u.username)));
    if (page.length < 100) return all;
  }
}
