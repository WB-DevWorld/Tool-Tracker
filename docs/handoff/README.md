# Run, pause and resume ToolTrack

For the story so far, lessons and known issues see [the knowledge base](../knowledge/README.md). Start with [implementation status](IMPLEMENTATION_STATUS.md), [decisions](DECISIONS_LOG.md) and [next work](QUEUE.md). Check [Actions](https://github.com/WB-DevWorld/Tool-Tracker/actions/workflows/ci.yml) for a successful **push** on main. Record its commit and run URL. A branch name alone cannot identify a known-good revision.

## Use a tested revision privately

1. Download the ToolTrack artifact from that run, extract the outer ZIP, then run `sha256sum --check SHA256SUMS` there. Compare checkpoint.json source with the selected GitHub SHA. Extract its .tar.gz and enter ToolTrack. Alternatively check out that exact Git commit. Artifacts request 90 days of retention. Keep a verified copy off site for longer pauses.
2. On a trusted machine with Node 24, Docker Engine and Docker Compose v2 with --wait support, run `node deploy/scripts/checkpoint.mjs up`. Allow network and disk for the initial builds. It generates private local credentials, migrates and seeds a separate PostgreSQL volume, then checks the app. Avoid reusing a working directory for different revisions.
3. Open http://localhost:3100 and register a local account. Save a tool with a department tag, add it to a private collection and check that it reopens. Only the web port binds to loopback. For a different port set CHECKPOINT_PORT consistently. This local HTTP setup is for a single trusted computer.
4. Use `node deploy/scripts/checkpoint.mjs verify` for HTTP checks or `node deploy/scripts/checkpoint.mjs status` to see the services. Use `node deploy/scripts/checkpoint.mjs stop` to pause, then `node deploy/scripts/checkpoint.mjs resume` in the same directory to restart the existing installation without rebuilding. Keep the Docker images, database volume and private .env.checkpoint. Never share that file or prune the volume.

## Preserve real work

A source archive contains neither built images nor user records. Stop does not create a backup. Before moving machines, pausing for an extended time or upgrading, preserve the code, images, protected configuration and an encrypted off-machine PostgreSQL dump. In the local installation identify the postgres container with status and run `docker exec CONTAINER pg_dump -U tooltrack -d tooltrack -Fc -f /tmp/backup.dump`, then `docker cp CONTAINER:/tmp/backup.dump /secure/path/backup.dump` to private storage outside the checkout. Remove the temporary container copy after verifying the transfer. Test restoration into a separate disposable database per [backup and restore](../BACKUP-RESTORE.md). Check sign-in and records before retiring the old copy. Do not run down -v, reset migrations or roll an old binary over an incompatible schema.

## Operations

Pause the scheduled development task or add docs/handoff/PAUSED through a PR. Record the last passing SHA and run, deployed digest if any, migration state, backup verification date and open work. Resume by checking both heads, actual deployment and backup health, then remove the marker through review or restart the task. Weekly CI can keep checking the default branch while development pauses.

PRs validate without publishing. Pushes on staging and main recheck, deploy to an isolated runner and package source after validation. For hosting, first verify WB branch rules, environments and independent server resources per [setup](../DOKPLOY-SETUP.md). WB_PUBLISH_ENABLED=true permits verified staging image publication. STAGING_DEPLOY_ENABLED=true additionally permits automatic staging rollout. WB_RELEASE_ENABLED=true permits manual release from main after staging acceptance. PRODUCTION_DEPLOY_ENABLED=true permits a separate approved production dispatch. Keep flags off until the corresponding environment is commissioned. Check [release policy](../DEVELOPMENT-RELEASE-POLICY.md) before promotion.
