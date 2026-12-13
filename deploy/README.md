# Deploying typewrit

Production is `typewrit.app` on a friend's Kubernetes cluster, deployed by Argo CD from this repo.

```
git push (main) ──► GitHub Actions: build the changed images ──► ghcr.io/vincent-gustafsson/typewrit-{server,web}:<sha>
                                   └─► commit "deploy: <sha>" (new tags in chart/typewrit/values.yaml)
                                                        └─► Argo CD syncs the chart ──► typewrit.app
```

- `chart/typewrit/`: the Helm chart. Server (1 replica, `Recreate`, a PVC for `PROJECTS_DIR`), web (nginx), a CloudNativePG `Cluster`, one Ingress (`/api` → server:3000, `/collab` → server:3001, `/` → web:8080).
- `argocd/typewrit.yaml`: the Argo CD Application (auto-sync, prune, self-heal, namespace `typewrit`).
- `../.github/workflows/build.yaml`: CI. Only images whose folder changed are rebuilt; the server image is ~9 GB (TeX Live), so its first build and push take a while.
- `../keycloak/production/typewrit-realm.json`: the realm for the friend's Keycloak (the dev realm without the fake `dev` provider).

No hand-made Secrets are needed: the database password comes from CNPG's generated `typewrit-db-app` Secret.

## Once: GitHub (you)

1. Create the **public** repo `Vincent-Gustafsson/typewrit` on GitHub, then:
   ```sh
   git remote add origin https://github.com/Vincent-Gustafsson/typewrit.git
   git push -u origin main
   ```
2. The push starts the `build` workflow (Actions tab). When it's done, `values.yaml` has real tags in a `deploy: <sha>` commit made by the bot: `git pull --rebase` before your next push.
3. GitHub → your profile → Packages: set `typewrit-server` and `typewrit-web` to **public** (once), so the cluster can pull them without credentials.

## Once: the cluster (the friend)

Needs: Argo CD, the CloudNativePG operator, Traefik as ingress class `traefik`, a default StorageClass, and the Cloudflare Tunnel sending `typewrit.app` to Traefik (already set up).

1. **Keycloak** (his):
   - Reachable as `https://auth.typewrit.app` (an Ingress, and `KC_HOSTNAME=https://auth.typewrit.app` or Traefik trusting the tunnel's `X-Forwarded-*` headers).
   - Import `keycloak/production/typewrit-realm.json` (Realm settings → Create realm → Browse). The provider credentials are placeholders (`${GOOGLE_CLIENT_ID:unset}`…): fill them in afterwards under Identity providers, or give Keycloak those env vars before importing.
   - Each provider's OAuth app gets the callback `https://auth.typewrit.app/realms/typewrit/broker/<google|github|microsoft>/endpoint`.
2. **Argo CD**: `kubectl apply -n argocd -f deploy/argocd/typewrit.yaml`.
3. Check: `kubectl -n typewrit get pods,cluster,ingress`, then https://typewrit.app/api/config and https://typewrit.app.

If his cluster needs other values (storage class, sizes), change `chart/typewrit/values.yaml` in this repo; Argo applies it.

## Checking the chart without a cluster

```sh
docker run --rm -v "$PWD/deploy/chart:/c" -w /c alpine/helm:3 lint typewrit
docker run --rm -v "$PWD/deploy/chart:/c" -w /c alpine/helm:3 template typewrit typewrit > /tmp/out.yaml
docker run --rm -v /tmp:/t ghcr.io/yannh/kubeconform:latest -strict -summary -schema-location default \
  -schema-location 'https://raw.githubusercontent.com/datreeio/CRDs-catalog/main/{{.Group}}/{{.ResourceKind}}_{{.ResourceAPIVersion}}.json' /t/out.yaml
```
