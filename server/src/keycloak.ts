// Keycloak admin API through the typewrit-server service account.
// Disabled without KEYCLOAK_URL and KEYCLOAK_CLIENT_SECRET.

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
  if (!res.ok) throw new Error(`Keycloak token: ${res.status} ${((await res.json().catch(() => ({}))) as { error?: string }).error ?? ""}`.trim());
  const body = (await res.json()) as { access_token: string; expires_in: number };
  token = { value: body.access_token, until: Date.now() + (body.expires_in - 30) * 1000 };
  return token.value;
}

async function call(method: string, path: string) {
  const res = await fetch(`${base}/admin/realms/${realm}${path}`, { method, headers: { Authorization: `Bearer ${await accessToken()}` } });
  const where = `Keycloak ${method} ${path.split("?")[0]}`;
  if (!res.ok && res.status !== 404) throw new Error(`${where}: ${res.status}`);
  // A 404 from a proxy in front of Keycloak (e.g. /admin not routed) isn't JSON
  if (res.status === 404 && !res.headers.get("content-type")?.includes("json"))
    throw new Error(`${where}: 404 from something other than Keycloak (is /admin reachable at KEYCLOAK_URL?)`);
  return res;
}

/** Deletes the Keycloak user with this id */
export async function deleteKeycloakUser(id: string): Promise<"deleted" | "not found" | "not configured"> {
  if (!keycloakAdmin) return "not configured";
  const res = await call("DELETE", `/users/${encodeURIComponent(id)}`);
  return res.status === 404 ? "not found" : "deleted";
}

export type KeycloakUser = { id: string; username: string; createdTimestamp: number };

/** Users created through an identity provider */
export async function providerUsers() {
  const all: KeycloakUser[] = [];
  for (let first = 0; ; first += 100) {
    const page = (await (await call("GET", `/users?briefRepresentation=true&first=${first}&max=100`)).json()) as KeycloakUser[];
    all.push(...page.filter((u) => /^(google|github|dev)\./.test(u.username)));
    if (page.length < 100) return all;
  }
}
