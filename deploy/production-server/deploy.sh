#!/usr/bin/env bash
# Deploy one approved commit of main to the production server, by hand:
#   deploy.sh <40-character commit> --yes-production
# Nothing schedules this. It refuses a commit that is not on main or whose
# "CI required" check has not passed, backs the database up first, runs the
# new release's migrations while the old version still serves, and goes back
# to the previous images if the new ones are not healthy. Migrations are not
# undone: see README.md.
set -euo pipefail
REPO="${REPO:-WB-DevWorld/Tool-Tracker}"
STACK="${STACK:-/opt/tooltrack-v03-production}"
sha="${1:-}"
[[ "$sha" =~ ^[0-9a-f]{40}$ ]] && [ "${2:-}" = --yes-production ] || {
  echo "usage: deploy.sh <40-character commit> --yes-production" >&2
  exit 2
}
cd "$STACK"
exec 9>.deploy.lock
flock -n 9 || { echo "another deploy is running" >&2; exit 1; }
# For root only: a failing migration can print a row. No umask for the whole
# script, because the images would take over the modes of the fetched files.
touch deploy.log && chmod 600 deploy.log
# Keeps the end of a log that has grown past 5 MB, in place: cron and a running
# script may still be writing to it.
trim() {
  local file
  for file in "$@"; do
    [ "$(stat -c %s "$file" 2>/dev/null || echo 0)" -gt 5000000 ] || continue
    (umask 077 && tail -c 1000000 "$file" >"$file.next") && cat "$file.next" >"$file"
    rm -f "$file.next"
  done
}
trim deploy.log build.log
log() { echo "$(date -u +%FT%TZ) $*" | tee -a deploy.log; }
value() { sed -n "s/^$1=//p" .env | tail -1; }
host=$(value HOST) tag=${sha:0:12} previous=$(value IMAGE_TAG)
[ -n "$host" ] || { echo "HOST is not set in .env" >&2; exit 1; }

api() { curl -fsS "https://api.github.com/repos/$REPO/$1"; }
on_main=$(api "compare/$sha...main" | python3 -c 'import json,sys; print(json.load(sys.stdin)["status"])')
case "$on_main" in ahead | identical) ;; *) log "refused $tag: not on main"; exit 1 ;; esac
verdict=$(api "commits/$sha/check-runs?check_name=CI%20required" |
  python3 -c 'import json,sys; r=json.load(sys.stdin)["check_runs"]; print(r[0]["conclusion"] if r else "missing")')
[ "$verdict" = success ] || { log "refused $tag: CI required is $verdict"; exit 1; }

rm -rf src-next
git init -q src-next
git -C src-next fetch -q --depth 1 "https://github.com/$REPO.git" "$sha"
git -C src-next checkout -q FETCH_HEAD
for kind in api tracker; do
  docker image inspect "tooltrack-v03-$kind:$tag" >/dev/null 2>&1 && continue
  docker build -q -f "src-next/apps/$kind/Dockerfile" --build-arg NEXT_PUBLIC_TRACKER_STORE=server \
    -t "tooltrack-v03-$kind:$tag" src-next >>build.log 2>&1 || { log "build failed for $tag"; exit 1; }
done

running=$(docker compose ps -q postgres 2>/dev/null || true)
if [ -n "$running" ]; then
  bash ./backup.sh || { log "backup failed; $tag not deployed"; exit 1; }
fi
next_compose=src-next/deploy/production-server/compose.yaml
# "up" replaces the containers before it runs the migrations, so a failing
# migration would leave nothing running. Run them on their own first.
if [ -n "$running" ] && ! IMAGE_TAG=$tag docker compose --project-directory "$STACK" -f "$next_compose" \
  run --rm --no-deps -T migrate </dev/null >>deploy.log 2>&1; then
  log "the migrations of $tag failed; nothing was replaced, still on $previous. See README.md, \"A failed migration\""
  exit 1
fi
[ -f compose.yaml ] && cp compose.yaml compose.previous.yaml
# $1: image tag, $2: compose file to run with it, then what to pass to "up".
switch() {
  install -m 600 "$2" compose.yaml.next && mv compose.yaml.next compose.yaml &&
    sed -i "s/^IMAGE_TAG=.*/IMAGE_TAG=$1/" .env &&
    docker compose up -d --remove-orphans "${@:3}" >>deploy.log 2>&1
}
# Without the older version's migrate step, which has nothing to add and
# refuses to run while a failed migration is on record.
go_back() { switch "$previous" compose.previous.yaml --no-deps postgres api tracker; }
healthy() {
  for _ in $(seq 1 "${HEALTH_TRIES:-36}"); do
    sleep 5
    ok=1
    for kind in api tracker; do
      id=$(docker compose ps -q "$kind")
      [ -n "$id" ] && [ "$(docker inspect -f '{{.State.Health.Status}}' "$id")" = healthy ] || ok=0
    done
    [ "$ok" = 1 ] || continue
    # Through the server's own proxy: the page, and sign-in's session check.
    curl -fsS -o /dev/null --resolve "$host:443:127.0.0.1" "https://$host/" &&
      curl -fsS -o /dev/null --resolve "$host:443:127.0.0.1" "https://$host/api/auth/get-session" && return 0
  done
  return 1
}
if switch "$tag" "$next_compose" && healthy; then
  rm -rf src && mv src-next src
  echo "$(date -u +%FT%TZ) $tag" >>.healthy
  log "deployed $tag"
  # Keep the running images and the last two healthy releases before them, by
  # name, so nothing of another app can go. Until three are on record, remove
  # nothing. The rule is staging's, which all teams agreed on.
  keep=$(tac .healthy | awk '!seen[$2]++ { print $2 }' | head -n 3)
  [ "$(wc -l <<<"$keep")" -eq 3 ] || exit 0
  for kind in api tracker; do
    docker images "tooltrack-v03-$kind" --format '{{.Tag}}' | grep -vxF -e "$keep" -e "$previous" -e '<none>' |
      while read -r old; do
        docker image rm "tooltrack-v03-$kind:$old" >/dev/null 2>&1 || log "could not remove tooltrack-v03-$kind:$old"
      done || true
  done
elif [ -n "$running" ] && [ "$previous" != none ]; then
  log "$tag is not healthy; going back to $previous"
  go_back && healthy && log "back on $previous" || log "GOING BACK FAILED: check the stack"
  exit 1
else
  log "$tag is not healthy; there is no earlier version to go back to"
  exit 1
fi
