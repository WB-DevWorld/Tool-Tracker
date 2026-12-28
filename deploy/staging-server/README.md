# v0.3 staging server

The staging server runs the v0.3 stack (PostgreSQL, migrations, API and tracker) from `/opt/tooltrack-v03-staging`. It's served through the server's Dokploy Traefik at https://tooltrack-staging.cetechbpa.com. `HOST` in `.env` sets that address, and it is also the default. It moved there on 24 December 2026, because AccessLobby can only register an address whose DNS the owner controls.

## Continuous deployment
A systemd timer runs `deploy.sh` every 5 minutes. The script:
1. Reads the head of `staging` from the public repository.
2. Waits until GitHub's **CI required** check has passed for that exact commit.
3. Clones the commit, gets `tooltrack-v03-api:<sha>` and `tooltrack-v03-tracker:<sha>`, and installs this folder's `compose.yaml`. It builds the two images on the server, or downloads them once [that is switched on](#download-the-images-instead-of-building-them).
4. Runs the new version's migrations while the old one still serves. If they fail, nothing is replaced and the commit is skipped; settle it with [these steps](../production-server/README.md#a-failed-migration).
5. Starts the new version, then checks both health checks, the page through Traefik, and `/api/auth/get-session` through the tracker's proxy.
6. If any check fails, rolls back to the previous images and compose file. It then skips that commit until a newer one arrives.
7. After a healthy release, adds a line to `.healthy` and keeps the running images and the last two healthy releases before them. It removes nothing until three are on record, and logs what it could not remove.

It needs no GitHub token or deploy key, because the repository and its check results are public. Production is never touched.

## Operating it
- Logs: `/opt/tooltrack-v03-staging/deploy.log` (deploys) and `build.log` (image builds).
- Deploy now: `systemctl start tooltrack-v03-staging-deploy.service`
- Pause deploys: `systemctl stop tooltrack-v03-staging-deploy.timer`
- Roll back by hand: set `IMAGE_TAG=<previous sha>` in `.env`, then run `docker compose up -d --no-deps api tracker`.
- `deploy.sh` is installed by hand, so a merged change to it does nothing until someone installs it (step 3 below).
- Secrets live only in `.env` (mode 600) on the server: database password, Better Auth secret and, once email is set up, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` and `MAIL_FROM`. After changing them, run `docker compose up -d`.

## Download the images instead of building them
Building on this shared server fills its disk, so the teams agreed to stop it ([shared servers](../../docs/operations/SHARED-SERVERS.md), line A6). GitHub already builds, tests and scans the same images for every commit. Three steps switch it over, in this order:
1. **Publish:** the owner sets the repository variable `WB_PUBLISH_ENABLED` to `true` (GitHub: Settings, Secrets and variables, Actions, Variables). From the next push to `staging`, GitHub publishes `ghcr.io/wb-devworld/tooltrack-api` and `tooltrack-tracker`, each with the tag `sha-<commit>`.
2. **Allow the download:** the owner makes those two packages public. They hold only what this public repository holds, and the server then needs no key.
3. **Switch the server:** install the current `deploy.sh` (below), then add `IMAGES=registry` to `.env`.

The script then never builds. If an image isn't published yet, it logs that once, keeps the running version and tries again 5 minutes later; `build.log` has the registry's answer. It refuses an image that was built from another commit. To undo, remove the `IMAGES` line.

An older version can be downloaded again after the nightly clean-up has removed it: `docker pull ghcr.io/wb-devworld/tooltrack-api:sha-<commit>`, then `docker tag` it as `tooltrack-v03-api:<first 12 characters>`. Do the same for the tracker, then roll back by hand as above.

## Fill from text
It stays off until the server has an Anthropic key. Set a monthly spend limit in the Claude Console first: that limit is the real ceiling. Then run this from a computer that can sign in to the server, and paste the key at the hidden prompt:
```sh
ssh -t <server> bash /opt/tooltrack-v03-staging/src/deploy/staging-server/set-ai-key.sh
```
The script checks the key with Anthropic at no cost, saves it in `.env` and restarts only the API. A refused key changes nothing. Add `off` at the end of the command to remove the key and switch the feature off. Never paste the key into chat, a pull request or the command itself.

## Move to another address
The timer installs `compose.yaml` but never replaces `deploy.sh`. An older `deploy.sh` keeps checking the old address, so it would roll back every deploy after the move. Update it as part of the move:
1. Point the new name's DNS record at the server, and wait until it answers. Traefik needs that to get the certificate.
2. Pause deploys (above).
3. Install the current script: `install -m 755 /opt/tooltrack-v03-staging/src/deploy/staging-server/deploy.sh /opt/tooltrack-v03-staging/deploy.sh`
4. In `.env`, set `HOST=<new name>` and `WEB_ORIGIN=https://<new name>`, both without quotes, then run `docker compose up -d`.
5. Open the new address and sign in. The old address stops answering, and everyone signs in once more, because sign-in belongs to one address.
6. Start the timer again: `systemctl start tooltrack-v03-staging-deploy.timer`

To undo, put the old `HOST` and `WEB_ORIGIN` back and run `docker compose up -d`.

## Install or update the deployer
```sh
install -m 755 deploy.sh /opt/tooltrack-v03-staging/deploy.sh
install -m 644 tooltrack-v03-staging-deploy.service tooltrack-v03-staging-deploy.timer /etc/systemd/system/
systemctl daemon-reload && systemctl enable --now tooltrack-v03-staging-deploy.timer
```
