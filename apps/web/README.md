# The first ToolTrack app

The November frontend: accounts, a catalogue of software tools, department tags and collections, on `/api/v1`. [`apps/tracker`](../tracker/README.md) replaces it. Keep it working and add nothing; when it is retired is the owner's decision ([KI-17](../../docs/knowledge/KNOWN_ISSUES_AND_TECHNICAL_DEBT.md)). Staging does not run it.

Run everything from the repository root:

```bash
pnpm dev:api      # port 3001, needs PostgreSQL
pnpm dev:web      # port 3000
pnpm build:web
```

Do not run pnpm inside this folder. It has a workspace file of its own, and pnpm would rewrite the old lockfile ([dependencies](../../docs/engineering/DEVELOPMENT.md#dependencies)).

## Department tags

A tool has one category and can have several tags. Department tags describe where software is used. Collections group saved tools independently of their categories and tags.

In My Tools, open **Department Tags** during the details step of Add Tool or when editing. Search by department name and select or clear any checkboxes. Cards show up to two badges and an overflow count. Tool Details shows all attached tags. **Filter by department** matches any selected department and applies together with search, category and access-type filters. Filters run on the tools loaded by the page. The API list returns at most the 100 most recently created tools; `GET /api/v1/tools/search` pages through all of them.

Tool Management owns the `Tag` catalog and the `ToolTag` junction. Each tool/tag pair is unique. Deleting a tool cascades to its junction rows and preserves the shared tags. Tool owners receive their tag assignments through the authenticated Tools API. Collection tool summaries omit tag assignments, including summaries used for public collaboration.

The existing Prisma seed upserts all 18 CETECH departments as system-managed `DEPARTMENT` tags and keeps the eight default categories. For local setup, apply migrations with `pnpm db:deploy`, then run `pnpm --dir apps/api exec prisma db seed`. The deployment initializer already runs the seed after a successful migration. Additional tags can be inserted through a controlled seed or administrative process using a unique, stable lowercase slug. Adding a tag row requires no schema migration, and the Department Tags picker displays only `DEPARTMENT` entries.

## Containers and release path

With a running Docker engine, from the repository root:

```bash
docker build -f apps/web/Dockerfile -t tooltrack-web:verify .
docker build -f apps/api/Dockerfile -t tooltrack-api:verify .
node deploy/scripts/verify-containers.mjs
node deploy/scripts/verify-runtime-targets.mjs
node deploy/scripts/verify-migration-gate.mjs
node deploy/scripts/verify-checkout-container.mjs
```

The scripts create only throwaway resources with random names. How this app was released is in the [CI/CD architecture](../../docs/CI-CD-ARCHITECTURE.md), [Dokploy setup](../../docs/DOKPLOY-SETUP.md) and [deployment runbook](../../docs/DEPLOYMENT-RUNBOOK.md).
