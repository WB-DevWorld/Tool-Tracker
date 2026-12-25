#!/usr/bin/env bash
# Watch the live site from another machine and send a phone alarm (ntfy) when
# it stops answering, once an hour while it stays down, and when it is back.
#   watch.sh                  one check; a timer runs it every 2 minutes
#   watch.sh --say TITLE TEXT send one message, for a test or a failed backup
# Settings are in watch.env beside this script, readable by root only: SITE is
# the address without a slash at the end, NTFY_URL the full topic address.
# Whoever knows the topic can read and send alarms, so it is a secret.
set -euo pipefail
cd "$(dirname "$0")"
value() { sed -n "s/^$1=//p" watch.env | tail -1; }
site=$(value SITE) topic=$(value NTFY_URL)
[ -n "$topic" ] || { echo "NTFY_URL is not set in watch.env" >&2; exit 2; }

# The topic goes in through standard input, so that it isn't in the process list.
say() { # priority, title, text
  printf 'url = "%s"\n' "$topic" |
    curl -fsS -o /dev/null -m 20 --retry 2 -K - -H "Priority: $1" -H "Title: $2" --data-raw "$3"
}
if [ "${1:-}" = --say ]; then say high "$2" "$3"; exit; fi
[ -n "$site" ] || { echo "SITE is not set in watch.env" >&2; exit 2; }

status() { curl -sS -o /dev/null -m 15 -w '%{http_code}' "$site$1" 2>/dev/null || true; }
# The page; the API; and the database, where an unused link is looked up. It must be a valid
# ID, because the API refuses anything else before it asks the database.
problem=''
for check in '/ 200 page' '/api/auth/get-session 200 sign-in' \
  '/api/v2/shared-collections/00000000-0000-4000-8000-000000000000 404 database'; do
  read -r path want name <<<"$check"
  got=$(status "$path")
  [ "$got" = "$want" ] || { problem="The $name check failed (answer ${got:-none})."; break; }
done

# state: failures in a row, and when the last alarm was sent (0 = none).
failures=0 alarmed=0
[ ! -s state ] || read -r failures alarmed <state
now=$(date +%s)
save() { echo "$1 $2" >state.next && mv state.next state; }
if [ -z "$problem" ]; then
  # A message that can't be sent is tried again at the next check.
  [ "$alarmed" = 0 ] || say default 'Tool Tracker is back' "$site answers again."
  save 0 0
  exit
fi
failures=$((failures + 1))
save "$failures" "$alarmed"
echo "$problem ($failures in a row)"
# One failed check can be a restart; two in a row are an alarm.
if [ "$failures" -ge 2 ] && [ $((now - alarmed)) -ge 3600 ]; then
  say urgent 'Tool Tracker is down' "$problem $site"
  save "$failures" "$now"
fi
