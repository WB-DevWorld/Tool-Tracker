#!/usr/bin/env bash
# Pull-based staging deployer for the v0.3 tracker stack.
#
# Runs on the staging server from a systemd timer. It deploys the head of
# the public staging branch once GitHub's "CI required" check has passed
# for that exact commit. It runs the new version's migrations while the old
# one still serves, then health-checks the new version and rolls back to the
# previous images if it fails. It needs no GitHub token or deploy
# key: the repository and its check results are public.
#
# Production is never touched by this script.
set -euo pipefail

REPO="${REPO:-WB-DevWorld/Tool-Tracker}"
BRANCH="${BRANCH:-staging}"
STACK="${STACK:-/opt/tooltrack-v03-staging}"
REQUIRED_CHECK="${REQUIRED_CHECK:-CI required}"
REGISTRY="${REGISTRY:-ghcr.io/wb-devworld}"

cd "$STACK"
# The public address: HOST in .env, which compose.yaml reads too.
HOST="${HOST:-$(sed -n 's/^HOST=//p' .env | tail -n 1)}"
HOST="${HOST:-tooltrack-staging.cetechbpa.com}"
# IMAGES=registry in .env downloads the images GitHub built, tested and
# published. Anything else builds them here, which fills the shared disk.
IMAGES="${IMAGES:-$(sed -n 's/^IMAGES=//p' .env | tail -n 1)}"
exec 9>"$STACK/.deploy.lock"
flock -n 9 || exit 0
# For root only: a failing migration can print a row. No umask for the whole
# script, because the images would take over the modes of the fetched files.
touch "$STACK/deploy.log" && chmod 600 "$STACK/deploy.log"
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
log() { echo "$(date -u +%FT%TZ) $*" | tee -a "$STACK/deploy.log"; }

head=$(git ls-remote "https://github.com/$REPO.git" "refs/heads/$BRANCH" | cut -f1)
[[ "$head" =~ ^[0-9a-f]{40}$ ]] || { log "could not read $BRANCH head"; exit 1; }
deployed=$(cat "$STACK/.deployed" 2>/dev/null || true)
[ "$head" = "$deployed" ] && exit 0
[ "$head" = "$(cat "$STACK/.failed" 2>/dev/null || true)" ] && exit 0

# Deploy only a commit whose required CI check has passed.
verdict=$(curl -fsS "https://api.github.com/repos/$REPO/commits/$head/check-runs?per_page=100" |
  python3 -c '
import json, sys
name = sys.argv[1]
runs = [r for r in json.load(sys.stdin).get("check_runs", []) if r["name"] == name]
print(runs[0]["conclusion"] or runs[0]["status"] if runs else "missing")
' "$REQUIRED_CHECK")
if [ "$verdict" != "success" ]; then
  [ "$verdict" = "failure" ] && log "skip ${head:0:12}: $REQUIRED_CHECK failed"
  exit 0
fi

tag=${head:0:12}
# GitHub publishes after its last check, so the images can come some minutes
# later. Never build instead: that is what this setting is there to stop.
fetch() {
  local kind ref revision
  for kind in api tracker; do
    ref="$REGISTRY/tooltrack-$kind:sha-$head"
    docker pull -q "$ref" || return 1
    revision=$(docker image inspect -f '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$ref")
    [ "$revision" = "$head" ] || { echo "$ref was built from ${revision:-an unknown commit}"; return 1; }
    docker tag "$ref" "tooltrack-v03-$kind:$tag" || return 1
  done
}
if [ "$IMAGES" = registry ] && ! fetch >>"$STACK/build.log" 2>&1; then
  if [ "$head" != "$(cat "$STACK/.waiting" 2>/dev/null || true)" ]; then
    log "waiting for the published images of $tag; build.log says why"
    echo "$head" >"$STACK/.waiting"
  fi
  exit 0
fi
log "deploying $tag"
rm -rf "$STACK/src-next"
git clone -q --depth 1 --branch "$BRANCH" "https://github.com/$REPO.git" "$STACK/src-next"
if [ "$(git -C "$STACK/src-next" rev-parse HEAD)" != "$head" ]; then
  log "branch moved during clone; retrying next run"
  exit 0
fi

build() {
  docker build -q -f "$STACK/src-next/apps/api/Dockerfile" -t "tooltrack-v03-api:$tag" "$STACK/src-next" &&
    docker build -q -f "$STACK/src-next/apps/tracker/Dockerfile" --build-arg NEXT_PUBLIC_TRACKER_STORE=server \
      -t "tooltrack-v03-tracker:$tag" "$STACK/src-next"
}
if [ "$IMAGES" != registry ] && ! build >>"$STACK/build.log" 2>&1; then
  log "build failed for $tag; staying on ${deployed:0:12}"
  echo "$head" >"$STACK/.failed"
  exit 1
fi

previous=$(sed -n 's/^IMAGE_TAG=//p' .env)
cp compose.yaml compose.previous.yaml
# Older commits have no compose file of their own: keep the current one.
next_compose="$STACK/src-next/deploy/staging-server/compose.yaml"
[ -f "$next_compose" ] || next_compose=compose.previous.yaml
# "up" replaces the containers before it runs the migrations, so a failing
# migration would leave nothing running. Run them on their own first.
if [ -n "$(docker compose ps -q postgres)" ] && ! IMAGE_TAG=$tag docker compose --project-directory "$STACK" \
  -f "$next_compose" run --rm --no-deps -T migrate </dev/null >>"$STACK/deploy.log" 2>&1; then
  log "the migrations of $tag failed; nothing was replaced, still on $previous"
  echo "$head" >"$STACK/.failed"
  exit 1
fi
# $1: image tag, $2: compose file to run with it, then what to pass to "up".
switch() {
  install -m 600 "$2" compose.yaml.next && mv compose.yaml.next compose.yaml &&
    sed -i "s/^IMAGE_TAG=.*/IMAGE_TAG=$1/" .env &&
    docker compose up -d --remove-orphans "${@:3}" >>"$STACK/deploy.log" 2>&1
}
# Without the older version's migrate step, which has nothing to add and
# refuses to run while a failed migration is on record.
go_back() { switch "$previous" compose.previous.yaml --no-deps postgres api tracker; }

healthy() {
  for _ in $(seq 1 36); do
    sleep 5
    api=$(docker inspect -f '{{.State.Health.Status}}' tooltrack-v03-staging-api-1 2>/dev/null || true)
    web=$(docker inspect -f '{{.State.Health.Status}}' tooltrack-v03-staging-tracker-1 2>/dev/null || true)
    if [ "$api" = healthy ] && [ "$web" = healthy ]; then
      # End to end through Traefik: the page, and auth through the tracker's proxy.
      curl -fsS -o /dev/null --resolve "$HOST:443:127.0.0.1" "https://$HOST/" &&
        curl -fsS -o /dev/null --resolve "$HOST:443:127.0.0.1" "https://$HOST/api/auth/get-session" &&
        return 0
    fi
  done
  return 1
}
# One line for each release that passed its health check. The storage report
# reads it to know which versions can be gone back to.
record() { echo "$(date -u +%FT%TZ) $1" >>"$STACK/.healthy"; }

if switch "$tag" "$next_compose" && healthy; then
  echo "$head" >"$STACK/.deployed"
  rm -f "$STACK/.failed"
  rm -rf "$STACK/src" && mv "$STACK/src-next" "$STACK/src"
  record "$tag"
  log "deployed $tag"
  # Keep the running images and the last two healthy releases before them.
  keep=$(tac "$STACK/.healthy" | awk '!seen[$2]++ { print $2 }' | head -n 3)
  # Until three are on record, remove nothing.
  [ "$(wc -l <<<"$keep")" -eq 3 ] || exit 0
  for kind in api tracker; do
    docker images "tooltrack-v03-$kind" --format '{{.Tag}}' | grep -vxF -e "$keep" -e "$previous" -e '<none>' |
      while read -r old; do
        docker image rm "tooltrack-v03-$kind:$old" >/dev/null 2>&1 || log "could not remove tooltrack-v03-$kind:$old"
        # The same image under its registry name, if it was downloaded.
        docker images "$REGISTRY/tooltrack-$kind" --format '{{.Tag}}' | grep "^sha-$old" |
          while read -r name; do docker image rm "$REGISTRY/tooltrack-$kind:$name" >/dev/null 2>&1 || true; done || true
      done || true
  done
else
  log "health check failed for $tag; rolling back to $previous"
  echo "$head" >"$STACK/.failed"
  go_back && healthy && record "$previous" && log "rolled back to $previous" || log "ROLLBACK FAILED: check the stack"
  exit 1
fi
