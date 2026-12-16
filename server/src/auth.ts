import { createHash, randomBytes } from "node:crypto";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { parse as parseCookies } from "hono/utils/cookie";
import { eq, lt } from "drizzle-orm";
import { db } from "./db/index.ts";
import { sessions, users } from "./db/schema.ts";
import { seen } from "./metrics.ts";
import { errorFields, log } from "./telemetry.ts";

export const TOS_VERSION = 2;

const issuer = (process.env.OIDC_ISSUER ?? "").split(",").map((s) => s.trim());
const keys = createRemoteJWKSet(new URL(process.env.OIDC_JWKS_URL ?? "http://invalid"));
const clientId = process.env.OIDC_CLIENT_ID ?? "typewrit-web";
const clientSecret = process.env.OIDC_CLIENT_SECRET ?? "";
const appUrl = (process.env.APP_URL ?? "http://localhost:8173").replace(/\/$/, "");
const appOrigin = new URL(appUrl).origin;
const secure = appUrl.startsWith("https:");
const redirectUri = `${appUrl}/api/auth/callback`;
// The browser goes to the issuer; the server reaches Keycloak at KEYCLOAK_URL if set
const keycloakUrl = process.env.KEYCLOAK_URL?.replace(/\/$/, "");
const endpoints = keycloakUrl
  ? `${keycloakUrl}/realms/${process.env.KEYCLOAK_REALM ?? "typewrit"}/protocol/openid-connect`
  : `${issuer[0]}/protocol/openid-connect`;
const providers = ["google", "github", ...(process.env.DEV_LOGIN === "true" ? ["dev"] : [])];

export const oidcConfigured = !!clientSecret;

const SESSION_COOKIE = "typewrit_session";
const LOGIN_COOKIE = "typewrit_login";
const SESSION_DAYS = 90;

export type Identity = { sub: string; name: string; email: string | null; admin: boolean };
export type User = typeof users.$inferSelect;

export async function verifyToken(token: string): Promise<Identity> {
  const { payload } = await jwtVerify(token, keys, { issuer, algorithms: ["RS256"] });
  if (payload.typ !== "Bearer" || payload.azp !== clientId) throw new Error("not an access token");
  return {
    sub: payload.sub!,
    name: String(payload.given_name ?? payload.name ?? ""),
    email: typeof payload.email === "string" ? payload.email : null,
    admin: ((payload.realm_access as { roles?: string[] } | undefined)?.roles ?? []).includes("typewrit-admin"),
  };
}

type Tokens = { access_token: string; refresh_token: string; expires_in: number; refresh_expires_in: number };

async function keycloak(path: string, params: Record<string, string>) {
  const res = await fetch(`${endpoints}${path}`, {
    method: "POST",
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, ...params }),
  });
  if (!res.ok) {
    const error = ((await res.json().catch(() => ({}))) as { error?: string }).error ?? "";
    throw Object.assign(new Error(`Keycloak ${path}: ${res.status} ${error}`.trim()), { status: res.status });
  }
  return res;
}

const hash = (value: string) => createHash("sha256").update(value).digest("base64url");
const expiry = (t: Tokens) => new Date(Date.now() + (t.refresh_expires_in > 0 ? t.refresh_expires_in : SESSION_DAYS * 86_400) * 1000);

// Identities of recently refreshed sessions, by session id, until their access token expires
const live = new Map<string, { identity: Identity; until: number }>();
const refreshing = new Map<string, Promise<Identity | null>>();

function remember(id: string, identity: Identity, t: Tokens) {
  live.set(id, { identity, until: Date.now() + (t.expires_in - 30) * 1000 });
}

// Keycloak decides: a refresh fails once its session has ended or the user is gone
async function refresh(id: string): Promise<Identity | null> {
  const [row] = await db.select().from(sessions).where(eq(sessions.id, id));
  if (!row || row.expiresAt < new Date()) {
    await dropSession(id);
    return null;
  }
  try {
    const t = (await (await keycloak("/token", { grant_type: "refresh_token", refresh_token: row.refreshToken })).json()) as Tokens;
    const identity = await verifyToken(t.access_token);
    await db.update(sessions).set({ refreshToken: t.refresh_token, refreshedAt: new Date(), expiresAt: expiry(t) }).where(eq(sessions.id, id));
    remember(id, identity, t);
    return identity;
  } catch (e) {
    const status = (e as { status?: number }).status;
    if (status === 400 || status === 401) {
      await dropSession(id);
      return null;
    }
    // Keycloak unreachable: keep a known identity rather than logging everyone out
    const known = live.get(id);
    if (known) return known.identity;
    throw e;
  }
}

async function sessionIdentity(cookie: string | undefined): Promise<Identity | null> {
  if (!cookie) return null;
  const id = hash(cookie);
  const known = live.get(id);
  if (known && known.until > Date.now()) return known.identity;
  let pending = refreshing.get(id);
  if (!pending) {
    pending = refresh(id).finally(() => refreshing.delete(id));
    refreshing.set(id, pending);
  }
  return pending;
}

async function dropSession(id: string) {
  live.delete(id);
  const [row] = await db.delete(sessions).where(eq(sessions.id, id)).returning();
  return row;
}

/** Ends every session of a user (their Keycloak user is deleted separately) */
export async function endUserSessions(userId: string) {
  for (const [id, { identity }] of live) if (identity.sub === userId) live.delete(id);
  await db.delete(sessions).where(eq(sessions.userId, userId));
}

export async function cleanupSessions() {
  await db.delete(sessions).where(lt(sessions.expiresAt, new Date()));
  for (const [id, { until }] of live) if (until < Date.now() - 3_600_000) live.delete(id);
}

// Cookies are SameSite=Lax; this also refuses cross-site requests that change things
export const sameOrigin = createMiddleware(async (c, next) => {
  const origin = c.req.header("origin");
  if (c.req.method !== "GET" && c.req.method !== "HEAD" && origin && origin !== appOrigin) return c.json({ error: "cross-site request" }, 403);
  await next();
});

export const authenticated = createMiddleware<{ Variables: { identity: Identity } }>(async (c, next) => {
  const identity = await sessionIdentity(getCookie(c, SESSION_COOKIE));
  if (!identity) return c.json({ error: "not logged in" }, 401);
  c.set("identity", identity);
  await next();
});

/** For the collaboration WebSocket: its upgrade request carries the cookie */
export async function identityFromHeaders(headers: Headers) {
  const origin = headers.get("origin");
  if (origin && origin !== appOrigin) return null;
  return sessionIdentity(parseCookies(headers.get("cookie") ?? "")[SESSION_COOKIE]);
}

export async function findUser(sub: string): Promise<User | undefined> {
  const [user] = await db.select().from(users).where(eq(users.id, sub));
  return user && user.tosVersion >= TOS_VERSION ? user : undefined;
}

// Requires a signed-up user who accepted the current ToS
export const requireUser = createMiddleware<{ Variables: { identity: Identity; user: User } }>(async (c, next) => {
  const user = await findUser(c.get("identity").sub);
  if (!user) return c.json({ error: "signup required" }, 403);
  if (user.blockedAt) return c.json({ error: "blocked" }, 403);
  c.set("user", user);
  seen(user, c.req.header("cf-ipcountry"));
  await next();
});

// Login as a confidential client: Keycloak's tokens stay on the server
export const authApi = new Hono();

const safePath = (p: string | undefined) => (p && p.length < 500 && /^\/(?![/\\])/.test(p) && !p.startsWith("/api/") ? p : "/");

authApi.get("/login", (c) => {
  const provider = c.req.query("provider") ?? "";
  if (!providers.includes(provider)) return c.text("unknown provider", 400);
  const state = randomBytes(16).toString("base64url");
  const verifier = randomBytes(32).toString("base64url");
  setCookie(c, LOGIN_COOKIE, JSON.stringify({ state, verifier, back: safePath(c.req.query("return")) }), {
    httpOnly: true, secure, sameSite: "Lax", path: "/api/auth", maxAge: 600,
  });
  const url = new URL(`${issuer[0]}/protocol/openid-connect/auth`);
  url.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "openid profile email",
    state,
    code_challenge: hash(verifier),
    code_challenge_method: "S256",
    kc_idp_hint: provider, // straight to the provider, no Keycloak page
  }).toString();
  return c.redirect(url.toString());
});

authApi.get("/callback", async (c) => {
  let saved: { state?: string; verifier?: string; back?: string } = {};
  try {
    saved = JSON.parse(getCookie(c, LOGIN_COOKIE) ?? "{}");
  } catch {}
  deleteCookie(c, LOGIN_COOKIE, { path: "/api/auth", secure });
  const { code, state } = c.req.query();
  if (!code || !saved.state || state !== saved.state || !saved.verifier) return c.redirect("/");
  try {
    const t = (await (await keycloak("/token", {
      grant_type: "authorization_code", code, redirect_uri: redirectUri, code_verifier: saved.verifier,
    })).json()) as Tokens;
    const identity = await verifyToken(t.access_token);
    const old = getCookie(c, SESSION_COOKIE);
    if (old) await dropSession(hash(old));
    const value = randomBytes(32).toString("base64url");
    const id = hash(value);
    await db.insert(sessions).values({ id, userId: identity.sub, refreshToken: t.refresh_token, expiresAt: expiry(t) });
    remember(id, identity, t);
    setCookie(c, SESSION_COOKIE, value, { httpOnly: true, secure, sameSite: "Lax", path: "/", maxAge: SESSION_DAYS * 86_400 });
    setCookie(c, "typewrit-just-in", "1", { secure, sameSite: "Lax", path: "/", maxAge: 60 }); // for the intro curtain
  } catch (e) {
    log.error("login failed", errorFields(e));
  }
  return c.redirect(safePath(saved.back));
});

// Ends the Keycloak session too
authApi.post("/logout", async (c) => {
  const value = getCookie(c, SESSION_COOKIE);
  const row = value && (await dropSession(hash(value)));
  deleteCookie(c, SESSION_COOKIE, { path: "/", secure });
  if (row) await keycloak("/logout", { refresh_token: row.refreshToken }).catch((e) => log.error("logout failed", errorFields(e)));
  return c.body(null, 204);
});
