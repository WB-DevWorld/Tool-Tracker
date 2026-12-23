# v0.3 staging server

The staging server runs the v0.3 stack (PostgreSQL, migrations, API and tracker) from `/opt/tooltrack-v03-staging`. It's served at https://tooltrack-staging.49-12-212-170.sslip.io through the server's Dokploy Traefik.

## Continuous deployment
A systemd timer runs `deploy.sh` every 5 minutes. The script:
1. Reads the head of `staging` from the public repository.
2. Waits until GitHub's **CI required** check has passed for that exact commit.
3. Clones the commit, builds `tooltrack-v03-api:<sha>` and `tooltrack-v03-tracker:<sha>` on the server, and installs this folder's `compose.yaml`.
4. Starts the new version, then checks both health checks, the page through Traefik, and `/api/auth/get-session` through the tracker's proxy.
5. If any check fails, rolls back to the previous images and compose file. It then skips that commit until a newer one arrives.

It needs no GitHub token or deploy key, because the repository and its check results are public. Production is never touched.

## Operating it
- Logs: `/opt/tooltrack-v03-staging/deploy.log` (deploys) and `build.log` (image builds).
- Deploy now: `systemctl start tooltrack-v03-staging-deploy.service`
- Pause deploys: `systemctl stop tooltrack-v03-staging-deploy.timer`
- Roll back by hand: set `IMAGE_TAG=<previous sha>` in `.env`, then run `docker compose up -d`.
- Secrets live only in `.env` (mode 600) on the server: database password, Better Auth secret and, once email is set up, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` and `MAIL_FROM`. After changing them, run `docker compose up -d`.

## Install or update the deployer
```sh
install -m 755 deploy.sh /opt/tooltrack-v03-staging/deploy.sh
install -m 644 tooltrack-v03-staging-deploy.service tooltrack-v03-staging-deploy.timer /etc/systemd/system/
systemctl daemon-reload && systemctl enable --now tooltrack-v03-staging-deploy.timer
```
