# Storage report

A daily report of what uses a shared Docker server's disk, who owns it, and what a clean-up could remove. **It removes nothing.** It is stage 1 of permanent storage management: the owner asked on 24 December 2026 for read-only discovery first, and for tests before any clean-up.

**Installed on the staging server since 29 December 2026,** where it runs every night; its first run was by hand and removed nothing. It is on no other server, and installing it there needs the owner's go. The teams that share the servers [agreed](../../docs/operations/SHARED-SERVERS.md) to use this one report, and that its first run on staging is by hand, at an announced hour. It uses `docker system df`, which is heavy, so run it at most twice a day.

## What it decides

Every image gets one decision and a reason. The first rule that applies wins, and any doubt protects.

| Decision | When |
| --- | --- |
| Protected | A container uses it, running or stopped; a Docker service runs it or would go back to it; no owner, or more than one; a deployment file names it; its project's lock is held; a build is running; its label `cetech.storage.keep` says so; it is one of the versions to go back to, counted for each image name from the one that runs, or newer than that; it is one of its name's last healthy releases, or fewer of those than `keep` are on record; no copy off this server is known; its age is unknown |
| Waiting | New, or unused for less than `min_age_hours`, counted from when a report first saw it unused; or any container was created in the last 30 minutes |
| Needs approval | It could go, but this is production |
| Candidate | It could go: unused, old enough, one known owner, newer versions kept |

A candidate has a digest that claims a copy elsewhere. **Check that copy before removing anything:** some versions of Docker give a digest to images that never left the server.

Versions are ordered by when a report first saw them and by creation date, and either order protects, so a second tag on an old version takes no place from a newer one. The report also lists teams without a new version for 30 days.

Volumes are always protected, attached or not. The build cache and the container logs are measured, never proposed.

Sizes say "at least": they count only what no other image shares. Docker's own "reclaimable" figure is higher, because it includes layers that running images still need.

On a server where another job removes every unused image each night, nothing gets old enough to become a candidate. The waiting images show what that job will take.

## Why it is safe to run

- It can run only the Docker commands listed in `READ_ONLY`, and has no code that removes anything.
- It asks Docker for named fields only, never for environment values or commands. From a deployment file it reads only the keys the policy names.
- It finds a held lock in the kernel's list instead of trying it. Trying would make a deployment that starts at that moment skip its turn.
- It checks containers, locks and builds again after measuring, and combines both answers.
- If any fact is missing, there is no new report, and the last one stays.

Access to Docker is as powerful as root, so only the server's administrator may run it or read its reports.

## Policy

`/etc/storage-report/policy.json` on the server, starting from [`policy.example.json`](policy.example.json). Never commit a real one: it lists what runs on a shared server. An unknown setting stops the report.

| Setting | Meaning |
| --- | --- |
| `environment` | `development`, `staging` or `production` |
| `min_age_hours` | 72 or more, 72 if left out |
| `cache_limit_gb` | Optional. Shows how far the build cache is over it |
| `projects.<name>.images` | Image names it owns. `*` may not come first |
| `projects.<name>.compose` | Its Compose project names |
| `projects.<name>.keep` | Versions to keep for each image name, the running one included: 3 or more, 3 if left out. Newer ones that failed or wait stay as well |
| `projects.<name>.locks` | Its deployment and backup lock files. A missing file protects the project, unless written as `{"path": "…", "may_be_absent": true}` |
| `projects.<name>.healthy` | A file with one line for each release that passed its health check, newest last: the tag, image name or digest, with other words such as the time allowed. If it is left out, missing or unreadable, everything of that project stays |
| `projects.<name>.references` | Files that name a version in use, and the keys to read |

## Install

```sh
install -d -m 700 /etc/storage-report /opt/storage-report
install -m 755 storage_report.py /opt/storage-report/
install -m 600 policy.example.json /etc/storage-report/policy.json   # then fill it in
install -m 644 storage-report.service storage-report.timer /etc/systemd/system/
systemctl daemon-reload && systemctl start storage-report.service && journalctl -u storage-report.service -n 20
systemctl enable --now storage-report.timer
```

It runs at 23:40 and 00:20 UTC, before and after a nightly clean-up at 23:50, at the lowest priority. To undo: `systemctl disable --now storage-report.timer`, then remove those files and `/var/lib/storage-report`.

## Reading it

- Last summary: `journalctl -u storage-report.service -n 20`
- Every decision with its reason: `/var/lib/storage-report/latest.json`
- Growth over time, one line for each run: `/var/lib/storage-report/history.jsonl`

Levels: `watch` from 70% used, `act` from 80%, `urgent` from 90%, `critical` from 95%. Nothing sends an alarm yet.

## Tests

`node --test deploy/tests/storage-report.test.mjs` has a test for each of the owner's eight safety points, against a stand-in for Docker. With `STORAGE_DOCKER_TESTS=1` it also carries out a proposal on the real Docker and checks that the application, its data and its build cache are whole. **Use that only on a Docker you can throw away.** CI does.

VERIFIED on 2026-12-24 with Docker 29.10 on its newer image store. An earlier version also passed on the older one (`overlay2`). Not covered: builds started through Docker's interface without its command line and not shown as in use. Project locks remain the main protection. The report cannot read a mark in a registry, so a team that records its healthy releases only there keeps everything.

### The teams' shared test list

Matlao keeps [the list](https://github.com/WB-DevWorld/AccessLobby/issues/367#issuecomment-8036688447) of 35 tests. Parts A to C are for a report, and part D only for a program that removes something. State on 28 December 2026:

| Number | State | Covered by |
| --- | --- | --- |
| 1, 2, 5 to 11, 13, 14, 16, 17, 19 to 21, 34 | Passes | The tests of the same subject, or named `shared list <number>` |
| 3, 4 | Passes | Versions are kept for each image name |
| 12 | Passes, by one rule | One policy holds for the whole server. **Where production also runs, set `environment` to `production`** |
| 18 | Does not apply | The report proposes images only, never a folder |
| 22 | Passes | `history.jsonl` lists exactly the images decided on, and the test on a real Docker removes that list |
| 23 | Passes, as a lower limit | Only the space that no other image shares is counted, and it is shown as "at least" |
| 24 | Passes | On a real Docker, images, containers and volumes are the same before and after |
| 15 | **Open** | The report reads no registry. Until it does, nothing is ever proposed on a registry's word |
| 25 to 33, 35 | Not needed yet | Only for a program that removes. The teams decide in January whether there will be one |
