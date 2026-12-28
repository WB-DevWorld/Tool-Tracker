#!/usr/bin/env bash
# Back up the production database: dump, prove the dump restores into a
# throwaway database, encrypt it and copy it off the server.
#   --quick       for the hourly run: read the whole dump instead of restoring
#                 it. check-offsite.sh restores the newest copy every night.
#   --local-only  skip the copy (for a rehearsal)
# Exits non-zero on any failure.
set -euo pipefail
STACK="${STACK:-/opt/tooltrack-v03-production}"
cd "$STACK"
mode="${1:-}"
case "$mode" in '' | --quick | --local-only) ;; *) echo "usage: backup.sh [--quick|--local-only]" >&2; exit 2 ;; esac
value() { sed -n "s/^$1=//p" .env | tail -1; }
user=$(value POSTGRES_USER) db=$(value POSTGRES_DB)
remote=$(value BACKUP_REMOTE) passphrase=$(value BACKUP_PASSPHRASE_FILE)
if [ "$mode" != --local-only ] && { [ -z "$remote" ] || [ ! -s "$passphrase" ]; }; then
  echo "BACKUP_REMOTE and BACKUP_PASSPHRASE_FILE must be set in .env" >&2
  exit 1
fi

# Written by connect-storage.sh; without it, rclone's own settings are used.
[ ! -f rclone.conf ] || export RCLONE_CONFIG="$STACK/rclone.conf"

umask 077
# One at a time: an hourly run and a deploy can meet.
exec 9>.backup.lock
flock -w 900 9 || { echo "another backup is still running" >&2; exit 1; }
# For a log that an older cron line created.
[ ! -f backup.log ] || chmod 600 backup.log
mkdir -p backups
name="tooltrack-$(date -u +%Y%m%dT%H%M%SZ).dump"
trap 'rm -f "backups/$name"' EXIT
pg() { docker compose exec -T postgres "$@"; }
pg pg_dump -U "$user" -d "$db" -Fc --no-owner >"backups/$name"

# pg_restore's own messages can quote a row, so they stay out of the log.
if [ "$mode" = --quick ]; then
  pg pg_restore --no-owner -f - <"backups/$name" >/dev/null 2>&1 || {
    code=$?
    echo "The new backup can't be read (pg_restore ended with $code)" >&2
    exit 1
  }
else
  # A dump that can't be restored is not a backup.
  check="restore_check_$$"
  pg createdb -U "$user" "$check"
  drop() { pg dropdb -U "$user" --if-exists --force "$check" >/dev/null 2>&1 || true; rm -f "backups/$name"; }
  trap drop EXIT
  pg pg_restore -U "$user" -d "$check" --exit-on-error --no-owner <"backups/$name" 2>/dev/null || {
    code=$?
    echo "The new backup doesn't restore (pg_restore ended with $code)" >&2
    exit 1
  }
  count='select (select count(*) from "user") || $$ users, $$ || (select count(*) from _prisma_migrations) || $$ migrations$$'
  echo "restored: $(pg psql -U "$user" -d "$check" -Atc "$count")"
fi

if [ "$mode" = --local-only ]; then
  echo "checked, not copied off the server"
  exit 0
fi
openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt -pass "file:$passphrase" \
  -in "backups/$name" -out "backups/$name.enc"
sha256sum "backups/$name.enc" | sed 's# backups/# #' >"backups/$name.enc.sha256"
rclone copy backups "$remote" --include "$name.enc*"
# Read it back and compare: not every storage can report a checksum.
rclone check backups "$remote" --one-way --download --include "$name.enc*"
# backup.cron raises the alarm when this gets old.
touch backups/.last-good
# Keep two days here and a week there. Reached only after a good new copy, so
# failing backups never remove the last ones.
find backups -name 'tooltrack-*.enc*' -mtime +1 -delete
rclone delete "$remote" --min-age 7d --include 'tooltrack-*.dump.enc*'
echo "$(date -u +%FT%TZ) $name.enc copied to $remote"
