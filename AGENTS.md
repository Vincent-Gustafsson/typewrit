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

Now: the deployment pipeline, built around **placeholder** apps before the real rewrite starts.

1. ✅ Repo skeleton: placeholder `server/` and `web/`, production Dockerfiles, `compose.yaml` for dev.
2. Helm chart in `deploy/`: web, server, Postgres (CNPG), Umami, ingress.
3. Argo CD Application (prod only) + GitHub Actions: build images to GHCR, commit the new tags to the chart.
4. Try it on Docker Desktop's Kubernetes (play the friend: install CNPG), then the friend's cluster.

## Layout

```
compose.yaml   # dev: db (Postgres 18), server, web
server/        # API: Hono on Node 24, runs the .ts directly (type stripping). Placeholder for now
web/           # Svelte 5 + Vite. Dockerfile: `dev` stage (Vite) for compose, default stage nginx with the static build
```

## Dev

`docker compose up --watch`, then http://localhost:8173 (Vite proxies `/api` to the server). Port 8173 because Windows reserves 5141–5240. Credentials in `compose.yaml` are dev-only.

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
- Open questions for the friend: CNPG version (the `Database` resource needs ≥ 1.25), storage class, ingress controller (and WebSockets through it), secrets tool, backup bucket, `auth.typewrit.app`, realm-only admin access.
