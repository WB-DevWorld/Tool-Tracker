#!/usr/bin/env bash
# Turn Fill from text on or off on the staging server.
#
#   set-ai-key.sh       asks for the Anthropic key, checks it and saves it
#   set-ai-key.sh off   removes the key
#
# The key is typed or pasted at a hidden prompt, so it never appears on
# screen, in shell history or in a process list. It is kept only in .env.
set -euo pipefail

STACK="${STACK:-/opt/tooltrack-v03-staging}"
cd "$STACK"
fail() { echo "$*" >&2; exit 1; }

grep -q 'ANTHROPIC_API_KEY' compose.yaml || fail "This version doesn't take the key yet. Nothing was changed."

key=
if [ "${1:-}" != off ]; then
  read -rsp 'Paste the Anthropic key, then press Enter (nothing will show): ' key
  echo
  key=$(printf %s "$key" | tr -d '[:space:]')
  [[ "$key" =~ ^sk-ant-[A-Za-z0-9_-]+$ ]] || fail 'That is not an Anthropic key. Nothing was changed.'
  # Listing models is free. The key goes in on stdin, not as an argument.
  status=$(printf 'header = "x-api-key: %s"\nheader = "anthropic-version: 2023-06-01"\n' "$key" |
    curl -sS -m 20 -o /dev/null -w '%{http_code}' -K - https://api.anthropic.com/v1/models) || true
  case "$status" in
    200) ;;
    401 | 403) fail 'Anthropic refused that key. Nothing was changed.' ;;
    *) fail "Could not check the key with Anthropic (${status:-no answer}). Nothing was changed." ;;
  esac
fi

# Wait for a running deploy: it edits the same .env.
exec 9>"$STACK/.deploy.lock"
flock -w 900 9 || fail 'A deploy is still running. Nothing was changed; try again later.'

umask 077
trap 'rm -f .env.next' EXIT
# awk ends a last line that has no newline, so the key gets its own line.
awk '!/^ANTHROPIC_API_KEY=/' .env >.env.next
[ -z "$key" ] || printf 'ANTHROPIC_API_KEY=%s\n' "$key" >>.env.next
mv .env.next .env

docker compose up -d --no-deps --wait --wait-timeout 180 api ||
  fail 'The key was saved, but the app did not come back healthy. Check: docker compose logs api'
if [ -n "$key" ]; then echo 'Done. Fill from text is on.'; else echo 'Done. Fill from text is off.'; fi
