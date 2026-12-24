# v0.3 production kit

**Prepared, not deployed.** Nothing here has run on the production server. Production changes only after the owner says go for that release.

The stack is the staging one (`deploy/staging-server`) with its own names, memory limits (about 1.5 GB in total), log rotation, backups and a deploy that a person starts. It runs beside the older ToolTrack on the same server and never touches it.

## Before the first deploy

| # | Needed | Who |
| --- | --- | --- |
| 1 | The owner's go for a named commit on `main` | Owner |
| 2 | An address, with DNS pointing at the server | Owner |
| 3 | Storage off the server for backups | Owner |
| 4 | The same commit checked on staging: sign up, add a tool, record a payment, invite a team member, reload | Tool Tracker |
| 5 | `rclone` installed on the server and connected to that storage | Tool Tracker, once the storage exists |
| 6 | At least 3 GB of memory and 10 GB of disk free | Tool Tracker |

## First deploy

```sh
mkdir -p /opt/tooltrack-v03-production && cd /opt/tooltrack-v03-production
# copy deploy.sh, backup.sh and .env.example here from the approved commit
install -m 600 .env.example .env    # then fill it in on the server
./deploy.sh <commit> --yes-production
./backup.sh                         # must end with "copied to"
```

Then, in a browser: sign up, add a tool and a subscription, record a payment, reload, sign out and sign in again.

Schedule the backup daily, away from the other jobs on the server, for example in `/etc/cron.d/tooltrack-v03-backup`:

```
17 2 * * * root /opt/tooltrack-v03-production/backup.sh >>/opt/tooltrack-v03-production/backup.log 2>&1
```

## Going back

- **Before people use it:** `docker compose down` in the folder. The database volume stays.
- **A bad release:** `deploy.sh` goes back to the previous images by itself when the new ones are not healthy. By hand: set `IMAGE_TAG` in `.env` to the previous tag and run `docker compose up -d`.
- **A release whose migration can't be used by the older version:** stop the stack and restore the backup taken just before it, into a new database, with the owner's agreement. Anything saved since that backup is lost, so prefer fixing forward.

Open an encrypted backup with `openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -pass file:<passphrase file> -in <file>.enc -out <file>`, then follow [backup and restore](../../docs/BACKUP-RESTORE.md).

## After Docker restarts or crashes

The containers use `restart: always`, so they come back by themselves, even after a crash of Docker. `unless-stopped` did not do that on the shared staging server on 24 December. It also means that a container stopped by hand with `docker stop` starts again when Docker does. To keep the app down, use `docker compose down`; the database volume stays.

Never run `docker buildx history` on a shared server. It crashed Docker on staging that day. Look at space with `df -h /`.

## What has been rehearsed

On 23 December 2026, on a throwaway machine behind Traefik with a test certificate: a first deploy, sign-up, an encrypted backup restored, copied and opened again, a refused commit whose CI had failed, a deploy refused because its backup couldn't run, and a deliberately broken release that went back to the previous one with the account intact. The images were built without the Alpine package upgrades, which CI covers. Not rehearsed: the real server, its DNS and certificate, and real backup storage.
