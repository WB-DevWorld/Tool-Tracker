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
| 5 | That storage connected with `connect-storage.sh`, which also installs `rclone` | Tool Tracker, once the storage exists; the owner types its password or keys |
| 6 | At least 3 GB of memory and 10 GB of disk free | Tool Tracker |

## First deploy

```sh
mkdir -p /opt/tooltrack-v03-production && cd /opt/tooltrack-v03-production
# copy the .sh and .cron files and .env.example here from the approved commit
./prepare.sh tooltrack.cetechbpa.com   # .env with new secrets; prints none
./connect-storage.sh box               # or s3; asks for the access details
./deploy.sh <commit> --yes-production
./backup.sh                            # must end with "copied to"
./check-offsite.sh                     # fetches that backup and restores it
install -m 644 backup.cron /etc/cron.d/tooltrack-v03-backup   # or backup-daily.cron, see below
```

**Keep a copy of `backup-passphrase` away from this server,** in a password manager. Without it no backup can be opened.

### Which storage

| | Hetzner Storage Box (`box`) | A bucket that speaks S3 (`s3`) |
| --- | --- | --- |
| Have ready | Server name, username, password | Endpoint, region, bucket name, access key, secret key |
| Better | A sub-account that sees only its own folder | A key for that one bucket only that can list, read and write, but can't delete versions for good |
| Settings there | None for SFTP. "External Reachability" only if the server is outside Hetzner's network | The bucket stays private, and keeps old versions of a file for 8 days |

It must not be on the production or staging server. Backups are encrypted before they leave. The server keeps 2 days of them. The storage keeps every hour for 7 days (folder `hourly`) and the first of each day for 35 days (folder `daily`), so damage noticed after more than a week can still be undone. Old ones are removed only after a new one has arrived and been read back.

**Why the key shouldn't delete for good:** the script removes old copies by name. In a bucket that keeps versions, such as Backblaze B2, that only hides them, and the bucket deletes them later by its own rule. So whoever gets into this server can hide the backups but not destroy them. In Backblaze: a key with `listBuckets`, `listFiles`, `readFiles` and `writeFiles`, without `deleteFiles`, and the lifecycle setting "Keep prior versions for this number of days": 8. Some tools also ask for `listAllBucketNames`; this one doesn't.

Then, in a browser: sign in with AccessLobby once it is active for this address, add a tool and a subscription, record a payment, reload, sign out and sign in again.

`backup.cron` runs three jobs:

| When (server time) | What |
| --- | --- |
| Every hour at :41 | `backup.sh --quick`: a new backup, read through from start to end, encrypted, copied and read back |
| Every night at 02:51 | `check-offsite.sh`: the newest copy is fetched, opened and restored into an empty database. The log compares the number of rows in every table with the live database |
| Every hour at :56 | A message to the phone when no backup has arrived for three hours, or no daily copy was kept for 26 |

**On a server that other projects use too,** install `backup-daily.cron` in its place: one backup a day at 01:41, the same test restore at 02:51, and a message after 26 hours without a backup. Up to a day of work can then be lost, instead of about an hour. Moving to the hourly file later is one copy; the storage stays the same.

A single failed hour stands only in the log. A failed nightly restore sends a message at once. Both messages need [the alarm](../alarm/README.md) beside this. The jobs and their alarm run on the same server; when the whole server stops, the alarm on the other machine says so.

Every three months a person reads the last nightly result in `backup.log` and once opens a copy with the passphrase from the password manager, because only that proves that the kept passphrase is the right one.

Only root can read `backup.log` and `deploy.log`. A failed migration can print the value it stumbled over into `deploy.log`, so don't copy from it into a public issue either.

When a backup doesn't restore, the scripts say so and give the exit code, but not PostgreSQL's own message, because that can quote a person's data. The database container's log (`docker compose logs postgres`) has the reason; don't copy it into a public issue.

## Processor and memory caps

Each container has a memory limit and a processor cap (`cpus`) in `compose.yaml`: one core for the database, one for the API and half for the tracker. So a rush here leaves room for the server's other apps. Docker refuses to start a container whose cap is above the server's cores, so keep each at 1 or lower unless you know the server.

## Going back

- **Before people use it:** `docker compose down` in the folder. The database volume stays.
- **Old versions:** after a healthy release, `deploy.sh` keeps the running images and the last two healthy ones before them, and removes older ones of Tool Tracker by name. It removes nothing until three are on record in `/opt/tooltrack-v03-production/.healthy`, one line for each release that passed its checks. Leave that file in place when you go back by hand. The build cache is left to Docker.
- **Logs:** `deploy.log`, `build.log` and `backup.log` keep their last 1 MB once they pass 5 MB.
- **A bad release:** `deploy.sh` goes back to the previous images by itself when the new ones are not healthy. That works only during the deploy: every night at 23:50 UTC the server removes images that no container uses, so the earlier version is gone the next day. Then run `deploy.sh` with the earlier commit, which builds it again.
- **A failed migration:** `deploy.sh` runs the new release's migrations before it replaces anything. If one fails, the older version keeps running and the deploy stops. See the next section.
- **A release whose migration can't be used by the older version:** stop the stack and restore the backup taken just before it, into a new database, with the owner's agreement. Anything saved since that backup is lost, so prefer fixing forward.

### A failed migration

The site stays up, but every later release is refused (Prisma error P3009) until this is settled. With the owner's agreement, because it changes the live database:

1. Read the cause and the migration's name at the end of `deploy.log`. The backup from just before is in the backup storage.
2. A failed migration can leave its first steps behind: in the rehearsal, a table it had created was still there. Compare the database with the migration file, and undo by hand what it did.
3. Mark it as undone: `docker compose run --rm --no-deps -T migrate node /app/node_modules/prisma/build/index.js migrate resolve --rolled-back <migration name>`
4. Deploy the repaired release.

Because the older version still serves while the migrations run, a migration must not remove or rename anything that version uses.

Open an encrypted backup with `openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -pass file:<passphrase file> -in <file>.enc -out <file>`, then follow [backup and restore](../../docs/BACKUP-RESTORE.md).

## After Docker restarts or crashes

The containers use `restart: always`, so they come back by themselves, even after a crash of Docker. `unless-stopped` did not do that on the shared staging server on 24 December. It also means that a container stopped by hand with `docker stop` starts again when Docker does. To keep the app down, use `docker compose down`; the database volume stays.

Never run `docker buildx history` on a shared server. It crashed Docker on staging that day. Look at space with `df -h /`.

## What has been rehearsed

On 23 December 2026, on a throwaway machine behind Traefik with a test certificate: a first deploy, sign-up, an encrypted backup restored, copied and opened again, a refused commit whose CI had failed, a deploy refused because its backup couldn't run, and a deliberately broken release that went back to the previous one with the account intact. The images were built without the Alpine package upgrades, which CI covers.

On 24 December 2026, the whole first install again from `prepare.sh` on, with the images of `main`:

- **Both kinds of storage:** an SFTP-only server and a separate S3 server, each with a wrong password first. Nothing is saved then.
- **Backups:** copied, read back, fetched and restored. A damaged copy was noticed. With the storage gone, the backup failed and a new deploy was refused. Copies older than 35 days were removed, and only ours.
- **A crash of Docker:** Docker was killed, and the site was healthy again by itself in under a minute.

On 26 December 2026, updates with the app's own images from 24 December and small test migrations, for this script and staging's:

- **A migration that fails:** the older version kept answering without a gap, and nothing was replaced. The earlier script left no version running.
- **The next release after it:** refused until the steps above were done, then deployed.
- **A release that never becomes healthy:** went back by itself after its migration had worked. The site was away for as long as the health checks wait, up to 3 minutes; an ordinary update took about 30 seconds.

On 28 December 2026, the hourly backup, against a local PostgreSQL and a local S3 server: connected, copied, read back, fetched and restored, with the rows of all 40 tables compared. Hourly copies older than 7 days and daily ones older than 35 were removed; younger ones and files that aren't ours stayed. All of it went through a gate that refuses what a key without `deleteFiles` can't do. With a key that can't even hide a file, the backup still counts and the log says that old copies stay. A second run waited for the first. With the storage gone the run failed and didn't count as a good backup.

Not rehearsed: a real bucket with such a key, the real server, its DNS and certificate, the real storage, and signing in with AccessLobby there.
