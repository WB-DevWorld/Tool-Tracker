
# ToolTrack

Tool Tracker keeps a person's or a team's software tools, subscriptions, expenses and records in one place, with renewals, approvals and reminders.

| Part | What it is |
| --- | --- |
| `apps/tracker` | The product frontend (v0.3) |
| `apps/api` | The API. `/api/v2` serves the tracker, `/api/v1` serves the first app |
| `apps/web` | The first frontend. The tracker replaces it feature by feature |

**New here, or an AI agent?** Read the [AI agent guide](docs/knowledge/AI_AGENT_GUIDE.md). **From another team?** The [knowledge base](docs/knowledge/README.md) holds our history, decisions, mistakes and lessons.

The setup and tag sections below describe the first app. The tracker has its own [README](apps/tracker/README.md).

**Start or resume** with [the WB handoff](docs/handoff/README.md). For a private local copy with Node 24 and Docker Compose v2, run `node deploy/scripts/checkpoint.mjs up`. Open http://localhost:3100 after the smoke checks pass. Keep the generated local credentials private.

## Technology stack

- Next.js, React and TypeScript
- NestJS and TypeScript
- PostgreSQL
- Prisma ORM
- Better Auth
- pnpm workspaces
- GitHub Actions

## Architecture

The backend uses a Medusa-inspired modular monolith.

Business modules own their data and expose public contracts.

Foreign keys are allowed within a module, but not between independently owned modules.

## Development

Required tools:

- Node.js 24
- pnpm 11.5.3 (pinned in the root manifest)
- Git

Run installation from the repository root; `pnpm-lock.yaml` is authoritative. The legacy web lockfile is retained because it contains existing developer changes; do not install independently in `apps/web`.

Copy `.env.example` to `.env`, set local-only credentials, then run:

```powershell
pnpm install --frozen-lockfile
docker compose up -d
pnpm prisma:generate
pnpm db:deploy
pnpm --dir apps/api exec prisma db seed
pnpm prisma:validate
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm dev:web
pnpm dev:api
```

The frontend will use port 3000 and the backend will use port 3001.

## Department tags

A tool has one category and can have several tags. Department tags describe where software is used. Collections group saved tools independently of their categories and tags.

In My Tools, open **Department Tags** during the details step of Add Tool or when editing. Search by department name and select or clear any checkboxes. Cards show up to two badges and an overflow count. Tool Details shows all attached tags. **Filter by department** matches any selected department and applies together with search, category and access-type filters. Filters run on the tools loaded by the page. The API list returns at most the 100 most recently created tools; `GET /api/v1/tools/search` pages through all of them.

Tool Management owns the `Tag` catalog and the `ToolTag` junction. Each tool/tag pair is unique. Deleting a tool cascades to its junction rows and preserves the shared tags. Tool owners receive their tag assignments through the authenticated Tools API. Collection tool summaries omit tag assignments, including summaries used for public collaboration.

The existing Prisma seed upserts all 18 CETECH departments as system-managed `DEPARTMENT` tags and keeps the eight default categories. For local setup, apply migrations with `pnpm db:deploy`, then run `pnpm --dir apps/api exec prisma db seed`. The deployment initializer already runs the seed after a successful migration. Additional tags can be inserted through a controlled seed or administrative process using a unique, stable lowercase slug. Adding a tag row requires no schema migration, and the Department Tags picker displays only `DEPARTMENT` entries.

## Collaboration

- main is the stable branch.
- Implement features in short-lived branches.
- Open pull requests for review.
- Follow the [working agreement](AGENTS.md).

Read [CURRENT-STATE.md](CURRENT-STATE.md) for verified progress and blockers. Features target staging after bootstrap; reviewed promotions target main. See [development/release policy](docs/DEVELOPMENT-RELEASE-POLICY.md), [pipeline architecture](docs/CI-CD-ARCHITECTURE.md), [Dokploy setup](docs/DOKPLOY-SETUP.md), [deployment runbook](docs/DEPLOYMENT-RUNBOOK.md), and [backup/restore](docs/BACKUP-RESTORE.md).

Container verification from the repository root (requires a running Docker engine):

```powershell
docker build -f apps/web/Dockerfile -t tooltrack-web:verify .
docker build -f apps/api/Dockerfile -t tooltrack-api:verify .
node --test deploy/tests/*.test.mjs
node deploy/scripts/verify-containers.mjs
node deploy/scripts/verify-runtime-targets.mjs
node deploy/scripts/verify-migration-gate.mjs
node deploy/scripts/verify-checkout-container.mjs
```

These scripts create only randomly named disposable test resources. Dokploy reads `deploy/dokploy/compose.yaml` through its official GitHub App, with Auto Deploy OFF; Actions alone controls deployment. Owners manually configure the dashboard and guarded command described in the setup guide. The root compose file remains local-development configuration. Configure API_ORIGIN at web runtime and use the public HTTPS origin for WEB_ORIGIN and Better Auth. No staging or production deployment is enabled by default.

## Project scope

The first app includes authentication, tool management, predefined categories, search and filtering.

Tool and collection links are implemented. Only the owner edits or deletes a public collection. The owner can let others add tools and can switch on comments.

Subscriptions, payments, expenses, records, approvals, teams and the overview are in the tracker and `/api/v2`. See [implementation status](docs/handoff/IMPLEMENTATION_STATUS.md).
