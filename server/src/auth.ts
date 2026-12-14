import { createRemoteJWKSet, jwtVerify } from "jose";
import { createMiddleware } from "hono/factory";
import { eq } from "drizzle-orm";
import { db } from "./db/index.ts";
import { users } from "./db/schema.ts";
import { seen } from "./metrics.ts";

export const TOS_VERSION = 1;

const issuer = (process.env.OIDC_ISSUER ?? "").split(",");
const keys = createRemoteJWKSet(new URL(process.env.OIDC_JWKS_URL ?? "http://invalid"));
const clientId = process.env.OIDC_CLIENT_ID ?? "typewrit-web";

export type Identity = { sub: string; name: string; email: string | null; admin: boolean };
export type User = typeof users.$inferSelect;

export async function verifyToken(token: string): Promise<Identity> {
  const { payload } = await jwtVerify(token, keys, { issuer, algorithms: ["RS256"] });
  // ID tokens have the same issuer and azp; only access tokens may call the API
  if (payload.typ !== "Bearer" || payload.azp !== clientId) throw new Error("not an access token");
  return {
    sub: payload.sub!,
    name: String(payload.given_name ?? payload.name ?? ""),
    email: typeof payload.email === "string" ? payload.email : null,
    // A Keycloak realm role, given in Keycloak's admin console
    admin: ((payload.realm_access as { roles?: string[] } | undefined)?.roles ?? []).includes("typewrit-admin"),
  };
}

export const authenticated = createMiddleware<{ Variables: { identity: Identity } }>(async (c, next) => {
  const token = c.req.header("Authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (!token) return c.json({ error: "not logged in" }, 401);
  try {
    c.set("identity", await verifyToken(token));
  } catch {
    return c.json({ error: "invalid token" }, 401);
  }
  await next();
});

export async function findUser(sub: string): Promise<User | undefined> {
  const [user] = await db.select().from(users).where(eq(users.id, sub));
  return user && user.tosVersion >= TOS_VERSION ? user : undefined;
}

// For every route except /api/me and /api/signup: a signed-up user who accepted the current ToS
export const requireUser = createMiddleware<{ Variables: { identity: Identity; user: User } }>(async (c, next) => {
  const user = await findUser(c.get("identity").sub);
  if (!user) return c.json({ error: "signup required" }, 403);
  if (user.blockedAt) return c.json({ error: "blocked" }, 403);
  c.set("user", user);
  seen(user, c.req.header("cf-ipcountry"));
  await next();
});
