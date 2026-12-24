# Tool Tracker API

NestJS and PostgreSQL. `/api/v2` (in `src/workspaces`) serves the tracker; `/api/v1` serves the first app and gets nothing new.

| You want | Read |
| --- | --- |
| Routes, errors, headers, roles | [API](../../docs/architecture/API.md) |
| Modules and rules between them | [Architecture](../../docs/architecture/ARCHITECTURE.md#the-api) |
| Tables and migrations | [Database](../../docs/architecture/DATABASE.md) |
| Setup and settings | [Development guide](../../docs/engineering/DEVELOPMENT.md) |
| Rules for agents editing this folder | [AGENTS](AGENTS.md) |

From the repository root:

```bash
pnpm dev:api                      # port 3001, reloads on change
pnpm build:api
pnpm --dir apps/api test          # no database
pnpm --dir apps/api test:e2e      # built API, and TEST_DATABASE_URL to a throwaway migrated database
```

The end-to-end tests create accounts. Never point them at staging or production.
