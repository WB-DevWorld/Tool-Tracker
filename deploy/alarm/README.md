# Alarm for the live site

`watch.sh` checks the live site every 2 minutes and sends a message to a phone when it stops answering. It runs on **another server** than the live site, so it still works when that server is down.

| Check | Shows that |
| --- | --- |
| `/` answers 200 | The page and the certificate work |
| `/api/auth/get-session` answers 200 | The API answers |
| A shared link that doesn't exist answers 404 | The API can read the database. It answers 500 when it can't |

Two failed checks in a row send "Tool Tracker is down". It repeats each hour, and one message says when the site is back. A restart of less than 2 minutes normally sends nothing.

## Set up

1. Copy `watch.sh` to `/opt/tooltrack-watch` on the other server, and the two unit files to `/etc/systemd/system`.
2. Create `/opt/tooltrack-watch/watch.env` with `install -m 600 /dev/null watch.env`, then add two lines:
   - `SITE=` the live address, without a slash at the end
   - `NTFY_URL=` the full topic address on [ntfy](https://ntfy.sh). Use a long random topic name. Whoever knows it can read and send alarms, so keep it out of this repository.
3. Send a test: `./watch.sh --say "Test" "The alarm works"`. A person must see it on their phone.
4. Once the live site runs: `systemctl enable --now tooltrack-watch.timer`.

For planned work on the live server, stop the timer first and start it again after.

## A failed backup

Put `watch.sh` and the same `watch.env` on the live server too, without the timer. The backup jobs (`deploy/production-server/backup.cron`) then send a message when no backup arrived for three hours, when no daily copy was kept for 26, or when the nightly restore fails.

## What it doesn't do

- **Email.** ntfy.sh sends email only from an account with a verified address. Email alarms wait for that, or for our own sending account.
- **Notice that it stopped itself.** If the watching server is down, no alarm comes.
- **Notice that the live server's backup schedule itself stopped.** The jobs and the check on their age run there side by side.
