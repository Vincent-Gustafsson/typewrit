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
- **Allowed kinds only:** Deployment, Service, PersistentVolumeClaim (and ConfigMap / SealedSecret if ever needed). The chart has no Ingress, Postgres Cluster, ServiceAccount or Secret. Don't add other kinds without checking with the cluster owner.
- Resources (all containers set requests and a memory limit): server 250m CPU / 512Mi requests, 2Gi memory limit; web 10m / 32Mi, 128Mi limit. Total requests 260m CPU and 544Mi memory, limits 2176Mi memory; 2 pods; 20Gi storage. This fits the namespace quota (CPU requests 2, memory requests 2Gi, memory limits 4Gi, storage 30Gi including the 5Gi database, 20 pods).
- `.github/workflows/build.yaml`: CI. On push to `main` it builds only the images whose folder changed (the server image is ~9 GB because of TeX Live) and commits the new tags (`serverTag`, `webTag`) to `deploy/chart/typewrit/values.yaml`. Pull before pushing after a build.
- `keycloak/production/typewrit-realm.json`: the realm definition (see "Keycloak" below). Reference only, not applied by the chart.
- `deploy/argocd/typewrit.yaml`: an Argo CD Application for a cluster you own completely. **Not used on the friend's cluster**: he manages his own Application (path `deploy/chart/typewrit`, release name `typewrit`), the database and the Ingress.

## What the cluster owner provides

- **PostgreSQL** (CloudNativePG): Cluster `typewrit-db`, database and owner `typewrit`. The server reads the key `uri` of the generated Secret `typewrit-db-app` as `DATABASE_URL`. Migrations run when the server starts.
- **Ingress** for host `typewrit.app` on a dedicated Traefik entrypoint (Cloudflare Tunnel in front, TLS terminated there): `/api` → Service `typewrit-server` port `api`; `/collab` (WebSocket) → `typewrit-server` port `collab`; `/` → `typewrit-web` port `http`.
- **Keycloak** at `https://auth.typewrit.app`, realm `typewrit` (issuer `https://auth.typewrit.app/realms/typewrit`).
- Argo CD with a project that allows the kinds above.

If the chart's names (Services, port names, PVC, the Secret it reads) ever change, tell the cluster owner: his Ingress and database depend on them.

## Keycloak realm

The realm already exists on his cluster; **do not create or replace it**, and don't re-import `keycloak/production/typewrit-realm.json` over it. Keycloak's partial import doesn't carry realm settings or authentication flows, so check these by hand in the existing realm:

- Realm settings: registration off, password reset off, remember me off, login with email off, duplicate emails **allowed**, `VERIFY_PROFILE` required action disabled (otherwise users without a last name get a Keycloak form).
- Authentication flow `first login silent`: one execution, `idp-create-user-if-unique`, REQUIRED. Every identity provider uses it as its first broker login flow (first login creates the user and asks nothing; never links to an existing user).
- Identity providers `google`, `github`, `facebook` (aliases exactly these; the app sends `kc_idp_hint=<alias>`). Their client ids and secrets are placeholders in the file (`${GOOGLE_CLIENT_ID:unset}`…) and are only filled from Keycloak's environment: set the real values in the admin console. Each provider's OAuth app gets the callback `https://auth.typewrit.app/realms/typewrit/broker/<alias>/endpoint`.
- Username mappers (`oidc-username-idp-mapper`, IMPORT): `${ALIAS}.${CLAIM.sub}` for google, `${ALIAS}.${CLAIM.id}` for github and facebook (confirmed in production for google and github; facebook untested).
- Client `typewrit-web`: public, PKCE S256, redirect URIs and post-logout redirect URIs `https://typewrit.app/*`, web origins `+`.
- Keycloak must see the public host and scheme (`KC_HOSTNAME=https://auth.typewrit.app`, or Traefik trusting the tunnel's `X-Forwarded-*` headers).

The server's OIDC settings are chart values (`oidc.issuer`, `oidc.jwksUrl`, `oidc.clientId`); `DEV_LOGIN` is `false`.

## Once: GitHub (the repo owner)

1. The repo `Vincent-Gustafsson/typewrit` is public. The first push to `main` starts the `build` workflow; afterwards `values.yaml` has real tags in a `deploy: <sha>` commit by the bot.
2. GitHub → Packages: set `typewrit-server` and `typewrit-web` to **public** (once), so the cluster can pull them without credentials.

## Checking the chart without a cluster

```sh
docker run --rm -v "$PWD/deploy/chart:/c" -w /c alpine/helm:3 lint typewrit
docker run --rm -v "$PWD/deploy/chart:/c" -w /c alpine/helm:3 template typewrit typewrit
```

The render must contain only Deployment, Service and PersistentVolumeClaim.

No secrets are needed in this repo today. If one is ever needed, ask the cluster owner how to seal it (SealedSecret); never commit it in plain text.
