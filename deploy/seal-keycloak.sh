#!/bin/bash
# Seals the two Keycloak client secrets into a SealedSecret for the cluster owner.
# Run it yourself: it asks for the values (hidden), prints nothing secret, and writes
# the YAML to the file given as the first argument (default ~/typewrit-keycloak-sealed.yaml).
# Needs kubeseal and the cluster's public certificate (SEALED_CERT, default ~/Downloads/sealed-secrets-cert.pem).
set -eu

CERT=${SEALED_CERT:-$HOME/Downloads/sealed-secrets-cert.pem}
OUT=${1:-$HOME/typewrit-keycloak-sealed.yaml}

printf 'typewrit-web client secret (OIDC_CLIENT_SECRET): '
read -rs WEB; echo
printf 'typewrit-server client secret (KEYCLOAK_CLIENT_SECRET): '
read -rs SRV; echo

[ -n "$WEB" ] && [ -n "$SRV" ] || { echo "both secrets are required" >&2; exit 1; }

printf 'apiVersion: v1\nkind: Secret\nmetadata:\n  name: typewrit-keycloak\n  namespace: typewrit\ntype: Opaque\nstringData:\n  OIDC_CLIENT_SECRET: "%s"\n  KEYCLOAK_CLIENT_SECRET: "%s"\n' "$WEB" "$SRV" \
  | kubeseal --cert "$CERT" --scope strict --format yaml > "$OUT"

echo "Sealed YAML written to $OUT (safe to send; it only opens in his cluster)."
