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
# Cron still writes to it, so the end of a big one is kept in place.
if [ "$(stat -c %s backup.log 2>/dev/null || echo 0)" -gt 5000000 ]; then
  tail -c 1000000 backup.log >backup.log.next && cat backup.log.next >backup.log
  rm -f backup.log.next
fi
mkdir -p backups
# A run that was cut off, by a restart for example, leaves its unencrypted dump.
# The lock above means that none is in use now.
rm -f backups/tooltrack-*.dump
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
# Into a folder there, then read back and compared: not every storage can
# report a checksum.
keep() {
  rclone copy backups "$remote/$1" --include "$name.enc*"
  rclone check backups "$remote/$1" --one-way --download --include "$name.enc*"
}
keep hourly
# backup.cron raises the alarm when these get old.
touch backups/.last-good
# The first good backup of a day is kept longer, in a folder of its own.
today=$(date -u +%F)
if [ "$(cat backups/.last-daily 2>/dev/null)" != "$today" ]; then
  keep daily
  echo "$today" >backups/.last-daily
fi
# Two days here; there a week of hours and 35 days of days. Reached only after
# a good new copy, so failing backups never remove the last ones. The new copy
# counts even when an old one can't be removed.
find backups -name 'tooltrack-*.enc*' -mtime +1 -delete
for old in hourly:7d daily:35d; do
  rclone delete "$remote/${old%:*}" --min-age "${old#*:}" --include 'tooltrack-*.dump.enc*' ||
    echo "old copies in $remote/${old%:*} could not be removed" >&2
done
echo "$(date -u +%FT%TZ) $name.enc copied to $remote"
