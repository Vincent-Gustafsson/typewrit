# Deploying typewrit

Production is `typewrit.app` on a friend's k3s cluster (the "cluster owner"), deployed by his Argo CD from this repo. This file describes what the chart contains, what the cluster owner provides, and the names both sides rely on.

```
git push (main) ──► GitHub Actions: build the changed images ──► ghcr.io/vincent-gustafsson/typewrit-{server,web}:<sha>
                                   └─► commit "deploy: <sha>" (new tags in deploy/chart/typewrit/values.yaml)
                                                        └─► Argo CD syncs the chart ──► typewrit.app
```

## What this repo provides

- `deploy/chart/typewrit/`: the Helm chart, deployed with **release name `typewrit`** into namespace `typewrit`. It renders only:
  - Deployment `typewrit-server` (1 replica, `Recreate`; container ports `api` 3000 and `collab` 3001; probes `/healthz`, `/readyz`)
  - Service `typewrit-server` (port names `api` → 3000, `collab` → 3001)
  - PersistentVolumeClaim `typewrit-projects` (20Gi, mounted at `/data/projects` = `PROJECTS_DIR`)
  - Deployment `typewrit-web` (nginx on 8080) and Service `typewrit-web` (port name `http` → 8080)
  - Only with `umami.enabled: true`: Deployment `typewrit-umami` (Umami, probes `/api/heartbeat`) and Service `typewrit-umami` (port name `http` → 3000). It reads `DATABASE_URL` and `APP_SECRET` from the Secret `typewrit-umami` (see below); the chart creates no Secret.
  - Only with `openobserve.enabled: true`: Deployment `typewrit-openobserve` (`Recreate`, port `http` 5080, probes `/healthz`), Service `typewrit-openobserve` (`http` → 5080) and PVC `typewrit-openobserve` (4Gi at `/data`, kept on uninstall). It reads `ZO_ROOT_USER_EMAIL` and `ZO_ROOT_USER_PASSWORD` from the Secret `typewrit-openobserve`; the server reaches it through the Service (`OPENOBSERVE_URL`, never through the Ingress). Requests 100m / 512Mi, memory limit 1Gi. Together with the rest: memory requests 1312Mi of 2Gi, limits 3712Mi of 4Gi, storage 29Gi of 30Gi (4Gi are the new volume, so only 1Gi is left: ask before growing anything).
- **Allowed kinds only:** Deployment, Service, PersistentVolumeClaim and SealedSecret (his Argo project allows it; ConfigMap if ever needed). The chart has no Ingress, Postgres Cluster, ServiceAccount or Secret. Don't add other kinds without checking with the cluster owner.
- Resources (all containers set requests and a memory limit): server 250m CPU / 512Mi requests, 2Gi memory limit; web 10m / 32Mi, 128Mi limit; Umami 50m / 256Mi, 512Mi limit. Total requests 310m CPU and 800Mi memory, limits 2688Mi memory; 3 pods; 20Gi storage. This fits the namespace quota (CPU requests 2, memory requests 2Gi, memory limits 4Gi, storage 30Gi including the 5Gi database, 20 pods).
- `.github/workflows/build.yaml`: CI. On push to `main` it builds only the images whose folder changed (the server image is ~9 GB because of TeX Live) and commits the new tags (`serverTag`, `webTag`) to `deploy/chart/typewrit/values.yaml`. Pull before pushing after a build.
- `deploy/argocd/typewrit.yaml`: an Argo CD Application for a cluster you own completely. **Not used on the friend's cluster**: he manages his own Application (path `deploy/chart/typewrit`, release name `typewrit`), the database and the Ingress.

## What the cluster owner provides

- **PostgreSQL** (CloudNativePG): Cluster `typewrit-db`, database and owner `typewrit`. The server reads the key `uri` of the generated Secret `typewrit-db-app` as `DATABASE_URL`. Migrations run when the server starts.
- **Ingress** for host `typewrit.app` on a dedicated Traefik entrypoint (Cloudflare Tunnel in front, TLS terminated there): `/api` → Service `typewrit-server` port `api`; `/collab` (WebSocket) → `typewrit-server` port `collab`; `/` → `typewrit-web` port `http`.
- **Keycloak** at `https://auth.typewrit.app`, realm `typewrit` (issuer `https://auth.typewrit.app/realms/typewrit`).
- The Secret `typewrit-keycloak` with two keys:
  - `OIDC_CLIENT_SECRET`: the secret of the login client `typewrit-web` (Clients → typewrit-web → Credentials). **Required**: without it nobody can log in (the server starts anyway and logs `OIDC_CLIENT_SECRET is not set`).
  - `KEYCLOAK_CLIENT_SECRET`: the secret of the Keycloak client `typewrit-server` (Clients → typewrit-server → Credentials), which the server uses to delete Keycloak users (when someone deletes their account, an admin deletes a user, or a sign-up was never finished). Optional: without it the server starts anyway and those Keycloak users stay.

  Restart the server after creating or changing it (`kubectl -n typewrit rollout restart deployment typewrit-server`): env from a Secret is read at start.
- **Umami** (visit analytics, at `https://umami.typewrit.app`), before `umami.enabled` is set to `true`:
  - A database role `umami` and a database `umami` owned by it, in `typewrit-db`.
  - The Secret `typewrit-umami` with the keys `DATABASE_URL` (`postgresql://umami:<password>@typewrit-db-rw:5432/umami`; the password must be URL-safe) and `APP_SECRET` (a long random string). The repo never sees the values.
  - An Ingress for host `umami.typewrit.app`: `/` → Service `typewrit-umami` port `http`.
- **OpenObserve** (logs and error reports, UI at `https://errors.typewrit.app`), before `openobserve.enabled` is set to `true`:
  - Nothing for the Secret: `typewrit-openobserve` (`ZO_ROOT_USER_EMAIL`, `ZO_ROOT_USER_PASSWORD`) comes from the repo as a SealedSecret (`templates/openobserve-sealedsecret.yaml`).
  - An Ingress for host `errors.typewrit.app`: `/` → Service `typewrit-openobserve` port `http`. Only people logging in to the UI use it; the server and the browsers' reports go through the cluster-internal Service and `/api/errors`.
  - Logs older than `openobserve.retentionDays` (30) are deleted by OpenObserve itself.
- Argo CD with a project that allows the kinds above.

If the chart's names (Services, port names, PVC, the Secret it reads) ever change, tell the cluster owner: his Ingress and database depend on them.

## Keycloak realm

The realm exists on his cluster and is set up by hand in the admin console; **do not create, replace or import over it**. What it must contain (the dev realm `keycloak/import/typewrit-realm.json` has the same setup for local use):

- Realm settings: Sessions → SSO Session Idle **14 days**, SSO Session Max **60 days** (they cap how long a login lasts; Keycloak's defaults are 30 minutes and 10 hours). Registration off, password reset off, remember me off, login with email off, duplicate emails **allowed**, `VERIFY_PROFILE` required action disabled (otherwise users without a last name get a Keycloak form).
- Authentication flow `first login silent`: one execution, `idp-create-user-if-unique`, REQUIRED. Every identity provider uses it as its first broker login flow (first login creates the user and asks nothing; never links to an existing user).
- Identity providers `google` and `github` (aliases exactly these; the app sends `kc_idp_hint=<alias>`), with their client ids and secrets. Each provider's OAuth app gets the callback `https://auth.typewrit.app/realms/typewrit/broker/<alias>/endpoint`.
- Username mappers (`oidc-username-idp-mapper`, IMPORT): `${ALIAS}.${CLAIM.sub}` for google, `${ALIAS}.${CLAIM.id}` for github (both confirmed in production).
- Client `typewrit-web`: **confidential** (client authentication on), standard flow only, PKCE S256, valid redirect URI exactly `https://typewrit.app/api/auth/callback`, no post-logout redirect URIs or web origins needed. The server logs in with it and keeps the tokens; the browser only gets an HttpOnly session cookie.
- Client `typewrit-server`: confidential (client authentication on), **only** "Service account roles" enabled (no standard flow, no direct access grants). Service account roles: `realm-management` → `manage-users` and `view-users`. Client scopes: add `kc-admin-api` as **Default** (Keycloak 26.8 refuses admin API tokens without it: 401).
- Realm role `typewrit-admin`: whoever has it gets the admin site (`/admin`). Given by hand to the admins' own login accounts (e.g. `github.<number>`).
- Keycloak must see the public host and scheme (`KC_HOSTNAME=https://auth.typewrit.app`, or Traefik trusting the tunnel's `X-Forwarded-*` headers).

The server's OIDC settings are chart values (`appUrl`, `oidc.issuer`, `oidc.jwksUrl`, `oidc.clientId`), and so is the admin API (`keycloak.url`, `realm`, `clientId`). `keycloak.url` must reach Keycloak's `/admin` paths, which the public `auth.typewrit.app` doesn't route: use Keycloak's internal Service address, reachable from the `typewrit` namespace. The server also uses it for login, refresh and logout; `DEV_LOGIN` is `false`.

## Turning on OpenObserve (once the cluster owner's part exists)

1. Set `openobserve.enabled: true` in `values.yaml` and push. The server restarts with `OPENOBSERVE_URL` and starts shipping its logs; browsers' error reports (`/api/errors`) go the same way.
2. Log in at `https://errors.typewrit.app` with the Secret's login. Streams `server` and `browser` appear with the first records.
3. Alerts to Discord: create a webhook in a Discord channel, then run `deploy/openobserve-alerts.sh` with `OPENOBSERVE_BASE=https://errors.typewrit.app`, `OPENOBSERVE_AUTH=<email>:<password>` and `DISCORD_WEBHOOK_URL`. Safe to run again after changing a threshold.

## Turning on Umami (once the cluster owner's part exists)

1. Set `umami.enabled: true` in `values.yaml` and push. Argo starts Umami; it creates its tables at first start.
2. Log in at `https://umami.typewrit.app` with `admin` / `umami` and **change the password right away**.
3. Settings → Websites → Add website `typewrit.app`; copy its website id into `umami.websiteId` and push. The server then tells browsers to load Umami's script, and visits are counted (by route, cookieless, never with Do Not Track on).

## Once: GitHub (the repo owner)

1. The repo `Vincent-Gustafsson/typewrit` is public. The first push to `main` starts the `build` workflow; afterwards `values.yaml` has real tags in a `deploy: <sha>` commit by the bot.
2. GitHub → Packages: set `typewrit-server` and `typewrit-web` to **public** (once), so the cluster can pull them without credentials.

## Checking the chart without a cluster

```sh
docker run --rm -v "$PWD/deploy/chart:/c" -w /c alpine/helm:3 lint typewrit
docker run --rm -v "$PWD/deploy/chart:/c" -w /c alpine/helm:3 template typewrit typewrit --set umami.enabled=true
```

The render must contain only Deployment, Service and PersistentVolumeClaim.

Plain-text secrets never go in the repo. Agreed with the cluster owner (2026-12-15): **SealedSecrets for namespace `typewrit` may live in this repo**, sealed with his controller's public certificate, **strict scope** (the name and namespace in the manifest must match: namespace `typewrit`), values never pasted in chat. Ours: `typewrit-openobserve` (`templates/openobserve-sealedsecret.yaml`; the plain-text login is in the gitignored `.env`). His: `typewrit-db-app` (CNPG), `typewrit-umami` and `typewrit-umami-db` (the database URL carries a password he generated), and `typewrit-keycloak`, which stays in his repo: we only produce its sealed YAML with `deploy/seal-keycloak.sh` and send it to him. To seal something new: `printf '<Secret manifest>' | kubeseal --cert <cert.pem> --scope strict --format yaml`, never with the values on a command line that is logged.
