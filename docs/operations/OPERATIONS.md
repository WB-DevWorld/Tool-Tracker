# Operations

How a change reaches people, how to see what is running, and what to do when something breaks. For the exact server steps, use the page for that server.

| Environment | Runs | State on 2026-12-24 | Server guide |
| --- | --- | --- | --- |
| Local | Anything | [Development guide](../engineering/DEVELOPMENT.md) | |
| Staging | Tracker, API, PostgreSQL | Live, deploys itself from `staging` | [Staging server](../../deploy/staging-server/README.md) |
| Production | The same stack | **Prepared, not deployed** | [Production kit](../../deploy/production-server/README.md) |

Launch readiness changes daily and is only in [launch status](../handoff/LAUNCH-STATUS.md).

## From change to staging

```mermaid
flowchart LR
  B[Branch] --> P[Pull request to staging]
  P --> C{Three required checks}
  C -->|green| M[Merge]
  M --> R[CI again on staging]
  R -->|CI required passes| S["Server fetches the commit<br/>within 5 minutes"]
  S --> H{Healthy?}
  H -->|yes| L[Running]
  H -->|no| O[Previous version returns]
```

| Check | Required | What it does |
| --- | --- | --- |
| `CI required` | Yes | Types, lint, tests, builds, database, browser journey, container images |
| `dependencies` | Yes | Known high or critical vulnerabilities |
| `secrets-and-config` | Yes | Secrets and risky settings in files |
| Quality gate | No (KI-10) | The ten answers are filled in |
| GitGuardian | No | Secrets, by an outside service |

Branches must be up to date before merging. No approving review is required by the rules; [the release policy](../DEVELOPMENT-RELEASE-POLICY.md) says which changes need one anyway.

CI after a merge has taken 24 to 46 minutes, then the server needs up to five more plus the build. Until then the change is merged, not deployed.

**Promotion.** `main` is updated from `staging` by a pull request. Production deploys only a commit on `main`, by hand, with the owner's go.

## Two release paths

| Path | For | Use it? |
| --- | --- | --- |
| `deploy/staging-server`, `deploy/production-server` | The tracker and API | **Yes** |
| `deploy/dokploy`, `release.yml`, `deploy-staging.yml`, `deploy-production.yml` | The first app | No new use. Switched off by repository variables |

These pages describe the second path and are HISTORICAL for the current product: [CI/CD architecture](../CI-CD-ARCHITECTURE.md), [deployment runbook](../DEPLOYMENT-RUNBOOK.md), [Dokploy setup](../DOKPLOY-SETUP.md). Their safety reasoning is still worth reading. Retiring the path is [R-06](../knowledge/RECOMMENDATIONS.md).

## See what is running

| Question | Where |
| --- | --- |
| Which version? | `.deployed` and `IMAGE_TAG` in the stack's folder on the server |
| Did the last deploy work? | `deploy.log` there; `build.log` for image builds |
| What did the app say? | `docker compose logs api` or `tracker` |
| What went wrong for this person? | [The error log](#find-an-error-by-its-number), by the number they were shown |
| Is it up? | `GET /api/v2/health` through the site's address: tracker, API and database together. `/` for the tracker alone, `/api/v1/health` for the API's process alone |

What to know about them:

- **Two health checks.** `/api/v1/health` only says that the process answers. The containers use it, so a short database fault does not mark the API unhealthy. `/api/v2/health` also asks the database and is the one to give to a monitor. It does not test sign-in.
- **Logs are only on the server.** They go to the containers' output. Production keeps five files of 10 MB for each. A deploy replaces the containers and their logs. The API's failures are also in the database, which keeps them.
- **An alarm for the live site is prepared.** Another server checks the page, the API and the database every 2 minutes and sends a phone message: [the alarm](../../deploy/alarm/README.md). It starts with the first production install.
- **Logs must not hold** passwords, cookies, tokens, pasted text or file contents. Failures of outside services are logged as short codes, and errors as their kind and place in the code, never their message.

## Find an error by its number

Someone who sees "Something went wrong" or "This page stopped working" gets a number such as `482-109-375`. In the stack's folder on the server:

```sh
echo "select * from error_logs where number = '482-109-375'" |
  docker compose exec -T postgres sh -c 'psql -xU "$POSTGRES_USER" "$POSTGRES_DB"'
```

For the latest ones, use `select * from error_logs order by at desc limit 20`. To see what repeats: `select count(*), max(at), status, code, route, kind from error_logs group by 3, 4, 5, 6 order by 1 desc`.

| Column | Says |
| --- | --- |
| `at`, `status`, `code` | When, and what was answered. Compare the time with `deploy.log` for the version |
| `method`, `route` | What was asked, as a pattern: `:workspaceId` instead of the real one |
| `kind` | The kind of error and what caused it, such as `PrismaClientKnownRequestError P2002` |
| `places` | Where in the code, innermost first |

A crash of the page in someone's browser has status `0`, code `BROWSER` and method `PAGE`. Its `route` is the part of the app that was open, such as `#/tools`, and its `places` are lines in the built files of the version that ran. To find the source, build that version and look at the same place. Anyone can send such a report, so treat it as a hint. At most ten a minute are kept, from everyone together: some crashes show no number then.

**Not in the table?** Look in the log: `docker compose logs api tracker | grep 482-109-375`. It is only there when the database was the fault, when the API gave no answer (`API_UNAVAILABLE`, from the tracker's server), or when more than 30 errors came in one minute. A deploy clears that log.

Rows older than 90 days are removed once a day. The log says nothing about the person: ask them what they were doing.

## Routine

| When | Do |
| --- | --- |
| Each merge | Confirm that staging took it |
| Each week | Dependency updates; disk space on the shared server |
| Before a migration that changes data | Backup, and a test restore |
| Daily, once in production | The nightly restore in `backup.log` ends with "restored" |
| Every three months, once in production | Restore a backup somewhere else, with the passphrase from the password manager, and sign in to it |
| Before touching a shared server | See what else runs there and who plans to deploy ([L-039](../knowledge/LESSONS_LEARNED.md#l-039-shared-servers-need-shared-manners)) |

## What is removed by itself

Only what nobody can use or see any more. The rows go once a day, in the API itself ([`clean-up.service.ts`](../../apps/api/src/clean-up.service.ts)); each module names its own. A line `Removed:` in the API's log gives the kinds and counts.

| What | When | By |
| --- | --- | --- |
| Ended sign-ins with their AccessLobby receipts, and one-time codes | 1 day after they end | API, daily |
| Invitations, used or not | 30 days after they end, so 37 after they were made | API, daily |
| Receipts that make a request sent twice count once | 30 days | API, daily |
| Notes of which reminder email went out | 90 days | API, daily |
| Error log | 90 days | API, daily |
| Accounts whose owner asked for it | 30 days after asking | API, hourly |
| Files removed from an item | DonLoft's Trash at once, gone after 30 days there | API, hourly, once attachments are on |
| Container logs | 30 MB for each container on staging, 50 MB on the live server | Docker |
| `deploy.log`, `build.log`, `backup.log` | The last 1 MB is kept once they pass 5 MB | The scripts |
| Old versions of our images | The running one and two healthy ones before it stay | `deploy.sh`. On the shared servers the nightly clean-up takes unused ones first |
| Build cache | Every night at 23:50 UTC on the shared servers. Elsewhere Docker's own limit | The server |
| Backups of the live site | 2 days on the server; away from it 7 days of hourly and 35 days of daily ones | `backup.sh`, only after a good new copy |
| Build results at GitHub | 90 days | GitHub |

**Kept until someone decides:** items in Trash, history, payments and comments. How long is the owner's decision ([gap](../security/SECURITY_AND_PRIVACY.md#what-is-not-done-yet)). The proof that an account was deleted stays too; it names nobody. Images published at GitHub have no clean-up yet, and publishing is off.

## When something is wrong

1. **Write down the time and what people see.** Decide who acts and who watches.
2. **Stop making it worse.** Pause deployment (`systemctl stop` the timer on staging).
3. **Look:** health, `docker compose ps`, logs, disk space, then the last deployed commit.
4. **Choose the way back** from the table.
5. **Check as a person would:** sign in, open an item, save, reload.
6. **Afterwards:** a test that would have caught it, a line in [lessons](../knowledge/LESSONS_LEARNED.md), and an update to this page if it misled you.

| Trouble | First move |
| --- | --- |
| A new version misbehaves | Set the previous `IMAGE_TAG` and `docker compose up -d`, then revert the pull request |
| Staging does not update | CI on `staging` failed, or that commit failed once and is not tried again (KI-12). A new commit, or remove `.failed` after fixing the cause |
| The disk is full | Read the rules for [shared servers](SHARED-SERVERS.md) first. Remove our own old images. Never remove another team's. The [storage report](../../deploy/storage-report/README.md) will show who owns what once it is installed |
| An outside service fails | Empty its setting and restart. The app works without it |
| People see "Too many requests at once" | The [limits for each visitor](../security/SECURITY_AND_PRIVACY.md#limits-for-each-visitor). If it is everybody at once, check `TRUST_PROXY`. If it is one very large workspace, raise `LIMITS` in `serve.mjs` |
| The app is slow while the server is not busy | A container may have reached its processor cap: `docker stats`, then `cpus` in the compose file |
| Everyone is locked out of sign-in | `TRUST_PROXY` does not match the number of proxies |
| A credential leaked | Replace it at its source first, then in `.env`, restart, and tell the owner. Removing it from Git is not enough |
| Someone saw what they should not | Tell the owner at once. Keep the logs. Do not discuss it in this public repository |
| Data is wrong or missing | Stop writing. Do not repair by hand in the database before a backup |

**Migrations are never reversed.** The previous version must run on the newer database. If it cannot, fix forward or restore.

## Backup and disaster recovery

The method is in [backup and restore](../BACKUP-RESTORE.md); the script is [`backup.sh`](../../deploy/production-server/backup.sh), which dumps, proves that the dump restores, encrypts it and copies it off the server. It runs every hour, and every night the newest copy is fetched and restored ([schedule](../../deploy/production-server/README.md)).

| Loss | What brings it back | State |
| --- | --- | --- |
| A bad release | Previous images | Rehearsed 23 December |
| The production database | Last hourly backup. Up to an hour of work is lost | Rehearsed on a throwaway machine |
| The whole production server | A new server, the kit, `.env` from safe keeping, the last backup | UNKNOWN: never rehearsed. No target time agreed |
| Staging | Built again from `staging`. Its data is not backed up | Accepted: test data only |
| Attached files | DonLoft keeps them. Our backup holds only their identity | Depends on DonLoft |
| GitHub | Any clone. Every clone holds the whole history | VERIFIED: the owner's computer has one |

Kept outside this repository and needed for recovery: the server's `.env`, the backup passphrase and the domain account. A backup without its passphrase cannot be opened.

RECOMMENDED, for the owner to decide: how much work may be lost and how long recovery may take. Today's design implies one day and a few hours.
