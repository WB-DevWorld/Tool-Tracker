#!/usr/bin/env bash
# Prove that the newest backup away from this server can be used: fetch it,
# check it, open it with the passphrase and restore it into a throwaway
# database. The live database isn't touched. Run it after the first backup and
# once a month.
set -euo pipefail
STACK="${STACK:-/opt/tooltrack-v03-production}"
cd "$STACK"
value() { sed -n "s/^$1=//p" .env | tail -1; }
user=$(value POSTGRES_USER) remote=$(value BACKUP_REMOTE) passphrase=$(value BACKUP_PASSPHRASE_FILE)
[ -n "$remote" ] && [ -s "$passphrase" ] || { echo "BACKUP_REMOTE and BACKUP_PASSPHRASE_FILE must be set in .env" >&2; exit 1; }
[ ! -f rclone.conf ] || export RCLONE_CONFIG="$STACK/rclone.conf"

umask 077
work=$(mktemp -d)
check="offsite_check_$$"
pg() { docker compose exec -T postgres "$@"; }
trap 'pg dropdb -U "$user" --if-exists --force "$check" >/dev/null 2>&1 || true; rm -rf "$work"' EXIT

newest=$(rclone lsf "$remote" --include 'tooltrack-*.dump.enc' | sort | tail -1)
[ -n "$newest" ] || { echo "no backup found at $remote" >&2; exit 1; }
rclone copy "$remote" "$work" --include "$newest*"
(cd "$work" && sha256sum -c --quiet "$newest.sha256")
openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -pass "file:$passphrase" -in "$work/$newest" -out "$work/backup.dump"
pg createdb -U "$user" "$check"
# Its own messages can quote the refused row, so they stay out of the log.
pg pg_restore -U "$user" -d "$check" --exit-on-error --no-owner <"$work/backup.dump" 2>/dev/null || {
  code=$?
  echo "$newest doesn't restore (pg_restore ended with $code)" >&2
  exit 1
}
count='select (select count(*) from "user") || $$ users, $$ || (select count(*) from _prisma_migrations) || $$ migrations$$'
echo "$(date -u +%FT%TZ) $newest fetched from $remote and restored: $(pg psql -U "$user" -d "$check" -Atc "$count")"
