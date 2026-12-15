#!/bin/sh
# Creates or updates the OpenObserve alert template, Discord destination and alert rules.
# Safe to run again. Needs curl.
#
#   OPENOBSERVE_BASE   e.g. http://localhost:5080
#   OPENOBSERVE_AUTH   user:password
#   DISCORD_WEBHOOK_URL  the channel's webhook (never commit it)
#
# Alerts use custom conditions only (SQL and aggregation alerts fire on empty results in v1.2.0).
set -eu

: "${OPENOBSERVE_BASE:?}" "${OPENOBSERVE_AUTH:?}" "${DISCORD_WEBHOOK_URL:?}"
API="$OPENOBSERVE_BASE/api"
ORG=default
J='Content-Type: application/json'

call() { curl -sS -u "$OPENOBSERVE_AUTH" -H "$J" "$@"; }

TEMPLATE='{"name":"discord","type":"http","isDefault":false,"title":"","body":"{\"content\":\"[{alert_name}] {stream_name}: {alert_count} matches in the last {alert_period} min (alert limit: {alert_threshold})\"}"}'
call -X POST "$API/$ORG/alerts/templates" -d "$TEMPLATE" >/dev/null 2>&1 || true
call -X PUT "$API/$ORG/alerts/templates/discord" -d "$TEMPLATE" >/dev/null

DEST=$(printf '{"name":"discord","url":"%s","method":"post","skip_tls_verify":false,"headers":{},"template":"discord","type":"http"}' "$DISCORD_WEBHOOK_URL")
call -X POST "$API/$ORG/alerts/destinations" -d "$DEST" >/dev/null 2>&1 || true
call -X PUT "$API/$ORG/alerts/destinations/discord" -d "$DEST" >/dev/null

EXISTING=$(call "$API/v2/$ORG/alerts?type=logs")

# alert NAME STREAM COLUMN OPERATOR VALUE PERIOD_MIN THRESHOLD
alert() {
  name=$1 stream=$2 column=$3 op=$4 value=$5 period=$6 threshold=$7
  body=$(printf '{"name":"%s","stream_type":"logs","stream_name":"%s","is_real_time":false,"enabled":true,"destinations":["discord"],"context_attributes":{},"description":"","query_condition":{"type":"custom","conditions":{"or":[{"column":"%s","operator":"%s","value":"%s","ignore_case":false}]},"search_event_type":null,"multi_time_range":[]},"trigger_condition":{"period":%s,"operator":">","threshold":%s,"frequency":1,"frequency_type":"minutes","silence":60},"template":"discord"}' \
    "$name" "$stream" "$column" "$op" "$value" "$period" "$threshold")
  id=$(printf '%s' "$EXISTING" | grep -o "\"alert_id\":\"[^\"]*\",\"folder_id\":\"[^\"]*\",\"folder_name\":\"[^\"]*\",\"name\":\"$name\"" | sed 's/^"alert_id":"\([^"]*\)".*/\1/' | head -n1)
  if [ -n "$id" ]; then
    call -X PUT "$API/v2/$ORG/alerts/$id?type=logs" -d "$body"
  else
    call -X POST "$API/v2/$ORG/alerts?type=logs" -d "$body"
  fi
  echo
}

alert server-errors server level = error 10 5
alert browser-errors browser kind != "" 10 10
