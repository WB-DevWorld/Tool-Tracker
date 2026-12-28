# Shared servers: the storage agreement

Nine teams share servers with Tool Tracker. On 24 December 2026 they agreed on 16 lines about storage and clean-up. **The full text, with findings, evidence and how each disagreement was settled, is the [final agreement](https://github.com/WB-DevWorld/AccessLobby/issues/367#issuecomment-8046621645).** This page holds what Tool Tracker must do. Where the two differ, the agreement counts.

AccessLobby looks after the shared staging server. Every change there still needs the owner's yes.

## Before you touch a shared server

- **Never run** `docker buildx history`, `docker volume prune`, `docker system prune --volumes`, or `docker compose down -v`. The first one crashed Docker on staging on 24 December and stopped every team's apps. Never switch on Docker's `live-restore`: with Swarm on, Docker did not start in AccessLobby's test.
- **Do not use** the clean-up buttons in Dokploy.
- **Safe to read:** `docker ps`, `inspect`, `image ls`, `volume ls`, `network ls`, `service ls`, `info`, `version` and `df`. `docker system df` is heavy: at most twice a day.
- **Volumes:** none is removed without the owner's written yes that names it, its team's word that it is theirs, and a log entry written before the command. The one exception is a volume that a test made itself in the same run.
- **Free space:** below 10 GB, as `df -h` shows it, builds that can wait do wait. Above it, one build at a time, announced in the shared discussion first. A merge into `staging` starts a build.
- **After an outage:** start the existing containers, databases first. No new deployment and no clean-up until every app runs.
- **A stopped container or a local image is no way back.** A nightly job at 23:50 UTC is set to remove both, on production servers too.

## What Tool Tracker promised

Each step needs the owner's yes where it changes a server. Results are posted in the shared discussion, also when a step fails.

| Step | By | Done when |
| --- | --- | --- |
| Log limits on the staging containers (A7) | 31 December 2026 | Every container has a limit. In the code since 28 December, live with the next staging release |
| The rest of the shared tests for the [storage report](../../deploy/storage-report/README.md), which Tool Tracker maintains for all teams (A4) | 5 January 2027 | Every test in parts A to C passes or is named as open. [Done in the code on 28 December](../../deploy/storage-report/README.md#the-teams-shared-test-list), with number 15 open |
| Decide with all teams on moving Docker's images to the new disk and on a newer Docker (A15c, A16f) | 5 January 2027 | One decision, and one stop if it is yes |
| Packages in an image layer of their own (A5) | 9 January 2027 | New data per release measured before and after. In a local test the API's part fell from 928 MB to 10 MB, unpacked; still to be measured on staging |
| Build in GitHub, not on the server; only the main branches write the build cache (A6) | 9 January 2027 | No Tool Tracker build on a server. Ready in the code, [three steps](../../deploy/staging-server/README.md#download-the-images-instead-of-building-them) switch it on |
| One staging backup copied off the server and restored (A8) | 9 January 2027 | The restore works |
| Go back once, from a copy off the server and a fresh backup (A14) | 9 January 2027 | Proven, or recorded as failed |
| Install the [staging deploy script](../../deploy/staging-server/README.md) that no longer clears the shared build cache | 9 January 2027 | The script on the server matches the repository |

After seven complete daily reports, the teams decide whether any clean-up program is needed at all (A10). Until then nobody installs one.
