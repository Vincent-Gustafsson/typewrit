# typewrit

An Overleaf-style editor for short university reports, for me and possibly classmates. Source editor on the left, live PDF preview on the right, optional real-time collaboration.

**This repo is a fresh rewrite.** The previous version lives in `../typewrit-old` (its own git repo, not copied here). Its `AGENTS.md` holds the decisions made so far (stack, design, editor, collaboration, and the "Next version" plan: auth, metrics, admin site, Umami, GDPR). Read it as reference; port ideas, not code.

## Motto (important)

**"Writing reports can be fun"** is the app's motto. Use exactly that wording on the home page, the login page and similar first-impression places, and let it guide the tone: friendly and light, never bureaucratic.

## Working rules for the agent

- Keep it minimal and pragmatic. No speculative abstractions.
- Ask before adding a dependency, a service or a new pattern.
- TypeScript only. Everything runs in containers; don't assume Node on the host.
- Commit only when asked. Keep this file up to date.
- The user wants to approve the work **stage by stage** (not every edit): finish a stage, report, wait.

## Status

✅ Repo skeleton: placeholder `server/` and `web/`, production Dockerfiles, `compose.yaml` for dev.

**Now: local dev only.** The deployment (Helm chart, Argo CD, GitHub Actions) is postponed until there's something worth deploying; see "Deployment" below for what's decided. A first chart was written and thrown away on purpose. When it's picked up again:
1. Helm chart in `deploy/`: web, server, Postgres (CNPG), Umami, ingress (Traefik).
2. Argo CD Application (prod only) + GitHub Actions: build images to GHCR, commit the new tags to the chart.
3. Try it on Docker Desktop's Kubernetes (play the friend: install CNPG and Traefik), then the friend's cluster.

## Keep it deployable (while developing locally)

Cheap now, annoying to fix later:
- **All settings from environment variables** (database URL, issuer, folders). No hard-coded hosts or addresses; the browser uses `location.origin`.
- **State only in Postgres and one folder** (`PROJECTS_DIR`), which becomes one volume in Kubernetes. Nothing important lives anywhere else in a container.
- **Migrations run when the server starts**, so deploying is just starting the new version.
- **Keep `/healthz` and `/readyz`** working in the real server (liveness without the database, readiness with it).
- **Auth like production:** a Keycloak in the local compose stands in for the friend's, with the same realm setup (providers `google`, `github`, `microsoft`; the app's own buttons with `kc_idp_hint`). Switching to his is then only a change of issuer.
- Write down every new env var, service or volume in `compose.yaml` here, so the chart can be written from it later without guessing.

## Layout

```
compose.yaml   # dev: db (Postgres 18), keycloak, server, web
db/init/       # creates Keycloak's database (runs only when the Postgres volume is new)
keycloak/import/ # realms imported on Keycloak's first start: typewrit, dev-idp
server/        # API: Hono on Node 24, runs the .ts directly (type stripping). Placeholder for now
web/           # Svelte 5 + Vite. Dockerfile: `dev` stage (Vite) for compose, default stage nginx with the static build
```

## Dev

`docker compose up --watch`, then http://localhost:8173 (Vite proxies `/api` to the server, `/realms` and `/resources` to Keycloak). Port 8173 because Windows reserves 5141–5240. Credentials in `compose.yaml` are dev-only. Volume: `typewrit_postgres` (app and Keycloak databases).

- A plain `docker compose up -d` doesn't rebuild: after changing `vite.config.ts`, `package.json` or a Dockerfile, use `--build` (or `--watch`, which rebuilds on those files).

### Keycloak (local stand-in for the friend's)

Keycloak 26.8 (`start-dev`), database `keycloak` in the shared Postgres. Admin console: http://localhost:8080/admin (`admin` / `admin`). Issuer: `http://localhost:8173/realms/typewrit` (Keycloak takes the host from the request; Vite keeps `Host` unchanged).

- **Realm `typewrit`** (`keycloak/import/typewrit-realm.json`), headless, like production:
  - Client `typewrit-web`: public, PKCE S256, redirects and post-logout redirects `http://localhost:8173/*`.
  - No registration, no password reset, no login with email, duplicate emails allowed, `VERIFY_PROFILE` off (or users without a last name get a Keycloak form).
  - Providers `google`, `github`, `microsoft` (credentials from `.env`, see `.env.example`; `unset` without them) and the fake `dev`. All use the flow **"first login silent"**: only `idp-create-user-if-unique`, so first login creates the user without asking anything and never links to an existing user.
  - Usernames `<provider>.<id>` (username template mappers: `${ALIAS}.${CLAIM.sub}` for google and dev, `${ALIAS}.${CLAIM.id}` for github and microsoft, whose profiles have `id`, not `sub`; the real providers' templates are untested until their OAuth apps exist).
- **Realm `dev-idp`** (dev only, never in production): the **fake provider** behind `dev`, so tests can log in without real Google/GitHub accounts. Users `dev`/`dev`, `ada`/`ada`, and `dev2`/`dev2`, which shares dev's email to check that the same email at two providers stays two users. Its login form is the only Keycloak page anyone sees, and only in dev.
  - The `dev` provider has `disableUserInfo`: the browser gets tokens via `localhost:8173` but Keycloak calls dev-idp as `keycloak:8080`, so the userinfo call fails the issuer check. The ID token carries everything.
- Realm files are imported only when the realm doesn't exist. After editing one: delete the realm (admin console or `DELETE /admin/realms/<name>`) and `docker compose restart keycloak`. `${VAR:default}` placeholders in them are filled from Keycloak's environment.
- Verified with a script that logs in like a browser (`kc_idp_hint=dev` → fake provider's form → back with a code → PKCE token exchange): no `typewrit` page shown; dev, ada and dev2 get their own `sub` (dev2 ≠ dev despite the same email); logging in again gives the same `sub`; tokens carry `given_name` and `email`. Browsers send Keycloak's `Secure` cookies to `http://localhost`; a test client must too.

Type-check the server without Node on the host: run `npm ci && npx tsc` in a `node:24-slim` container on a copy of `server/`.

## Placeholder apps

- `server/src/index.ts`:
  - `GET /healthz`: liveness, answers without touching the database (a database outage must not restart the pod).
  - `GET /readyz`: readiness, `select 1` against Postgres; 503 takes the pod out of the Service without restarting it.
  - `GET /api/status`: `{ api, version (APP_VERSION), postgres (server version) }`, shown by the page.
  - Reads `DATABASE_URL`. Closes cleanly on SIGTERM.
- `web/`: one page with the motto and the status line ("Postgres 18.x connected"). Production image: `nginx-unprivileged` on port 8080, `/healthz`, SPA fallback to `index.html`, `/assets/` cached forever. No `/api` proxy in nginx: in production the **ingress** routes `/api` to the server.

## Deployment (decided)

- Production at `typewrit.app`, on a friend's Kubernetes with Argo CD. **Prod only** (no dev/staging environment in the cluster).
- **A Helm chart in `deploy/`, not plain manifests.** No Bitnami charts.
- **Images:** GitHub Actions builds them to GHCR and **commits the new tags to the chart itself** (not Argo CD Image Updater). Argo deploys from the repo.
- **Postgres:** the friend runs the CloudNativePG operator; our chart only declares a `Cluster` (database `typewrit`) plus a role and a `Database` for Umami. The server reads CNPG's generated `<cluster>-app` Secret. Backups (to object storage) later.
- **Keycloak:** hosted by the friend, not in our chart. Our realm `typewrit` there (ideally reachable as `auth.typewrit.app`); the chart only gets the issuer URL. **No Keycloakify:** the login page is the app's own; its "Continue with Google / GitHub / Microsoft" buttons send `kc_idp_hint=<provider>` so Keycloak goes straight to the provider and never shows its own pages. Realm side: providers named `google`, `github`, `microsoft`; first login asks nothing; no account linking; duplicate emails allowed. First login lands on the app's own `/welcome` (name, ToS).
- **Umami** for anonymous visit analytics, in the chart, using its own database in the same Postgres.
- Secrets are never committed. Until we know the friend's secrets tool, the chart expects Secrets with fixed names, created once by hand (listed in the chart's README).
- **The server:** exactly 1 replica with the `Recreate` strategy (collaboration and compile state live in memory, and the projects volume is ReadWriteOnce). Umami gets its own host, `umami.typewrit.app`; its database password must be URL-safe (it goes into a `postgresql://` URL), and its first login `admin` / `umami` must be changed right after the first deploy.
- **Traffic:** the friend's cluster opens no ports. A Cloudflare Tunnel (`typewrit`, configured in the Cloudflare dashboard) routes `typewrit.app` and `*.typewrit.app` to `http://traefik.kube-system.svc.cluster.local:80`, so **Traefik** is the ingress controller (`ingressClassName: traefik`) and our Ingress decides by host and path (`/api` → server, `/` → web). Cloudflare terminates TLS: no certificates or cert-manager in the cluster. New subdomains (`umami.`, later `auth.` if his Keycloak gets an Ingress) work without touching the tunnel, as long as they're one level deep (Cloudflare's certificate covers `*.typewrit.app`, not `a.b.typewrit.app`). WebSockets pass through both.
  - Traefik sees plain HTTP from cloudflared, so apps behind it see `X-Forwarded-Proto: http` unless Traefik trusts the tunnel's headers. Our app builds URLs from `location.origin` in the browser and doesn't care; Keycloak (his) needs a fixed `https://auth.typewrit.app` hostname or Traefik trusting the tunnel.
  - Visitor country and IP arrive as Cloudflare's `CF-IPCountry` / `CF-Connecting-IP` headers.
- Checking a chart without a cluster: `helm lint` / `helm template` with the `alpine/helm:3` image in Docker, then `ghcr.io/yannh/kubeconform` with the datreeio CRD catalog for the CNPG kinds. Pinned images that exist: `ghcr.io/cloudnative-pg/postgresql:18`, `ghcr.io/umami-software/umami:3.5.1`.
- Open questions for the friend: CNPG version (the `Database` resource needs ≥ 1.25), storage class (`local-path` if it's k3s, which Traefik in `kube-system` suggests), secrets tool, backup bucket, `auth.typewrit.app`, realm-only admin access.
