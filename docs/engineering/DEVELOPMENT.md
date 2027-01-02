# Development guide

From an empty computer to a merged change. How to contribute in short is in [CONTRIBUTING](../../CONTRIBUTING.md); how to test is in [Testing](TESTING.md).

## What you need

- Node.js 24 (exact version in `.node-version`)
- pnpm 11.5.3, through `corepack enable`
- Git
- Docker with Compose v2, or your own PostgreSQL 17, for anything that touches the API
- Chrome or Chromium, for the browser test

## Run the demonstration (five minutes, no database)

```bash
pnpm install --frozen-lockfile
pnpm dev:tracker
```

This is the tracker with sample data kept in your browser. Good for screens and wording. It proves nothing about the server.

## Run the real product

```bash
cp .env.example .env            # then set POSTGRES_PASSWORD, DATABASE_URL and BETTER_AUTH_SECRET
docker compose up -d            # PostgreSQL only
pnpm prisma:generate
pnpm db:deploy
pnpm --dir apps/api exec prisma db seed
```

Set `WEB_ORIGIN` and `BETTER_AUTH_URL` in `.env` to the address you will open, `http://localhost:3000`. Then, in two terminals:

```bash
pnpm dev:api                    # port 3001

NEXT_PUBLIC_TRACKER_STORE=server pnpm build:tracker
WEB_ORIGIN=http://localhost:3000 pnpm --dir apps/tracker start
```

In PowerShell set a variable first with `$env:NEXT_PUBLIC_TRACKER_STORE = 'server'`. Open http://localhost:3000 and create an account. The tracker must be rebuilt after each change, because the setting is fixed when it is built.

The first app runs with `pnpm dev:web` (port 3000) and `pnpm dev:api`. For a packaged copy of the first app see [the handoff](../handoff/README.md).

## Where things go

| You are changing | Edit |
| --- | --- |
| A screen | `apps/tracker/components` |
| A calculation or rule in the browser | `apps/tracker/lib`, and the same rule in the API |
| How the tracker saves | `apps/tracker/lib/serverStore.ts` |
| An endpoint | `apps/api/src/workspaces` |
| A table | `apps/api/prisma/schema.prisma`, then a [migration](../architecture/DATABASE.md#migrations) |
| What real users see | `apps/tracker/lib/features.ts` |
| Staging or production settings | `deploy/staging-server`, `deploy/production-server` |

The order for a new feature is in the [AI agent guide](../knowledge/AI_AGENT_GUIDE.md#how-to-add-or-change-a-feature); it is the same for people.

## Coding standards

What the code already does. Match the file you are in.

- **TypeScript, strict.** No unchecked input: the API validates every body and query with class-validator and refuses unknown fields.
- **Rules apart from input and output.** Decisions live in files without database, network or browser code, and have their own tests.
- **Thin controllers.** They read the request and call one service method.
- **One transaction** for a change and its activity line.
- **Comments say why,** in a sentence or two. Not what.
- **Words on screen** are plain and short, and follow the [design reference](../../apps/tracker/docs/experience.md). Errors say what to do next.
- **Accessibility** is part of the change: names, focus, keyboard, contrast.
- **Formatting:** Prettier for `apps/tracker` and `apps/api`; oxlint for the API; ESLint for `apps/web`.
- **Dates** in a workspace use that workspace's time zone. A due date is a date, not a moment.

**Commit messages** are one plain sentence that says what changes for people or the system. Conventional Commits are not used. Pull requests are merged into `staging` and named the same way.

## Dependencies

- `pnpm-lock.yaml` at the root is the only lockfile that counts. Always install with `--frozen-lockfile` from the root.
- **Do not run `pnpm` inside `apps/web`.** It holds a workspace file of its own, so pnpm rewrites the old lockfile there. Use `pnpm build:web` or `pnpm --dir apps/web ...` from the root. If the file changed, `git checkout apps/web/pnpm-lock.yaml`.
- Dependabot proposes updates to `staging` each week. Patch and minor updates merge when green. TypeScript 7 and Node 26 fail CI and wait.
- CI refuses a known high or critical vulnerability in any dependency.
- Prefer a version that is at least a day old ([L-062](../knowledge/LESSONS_LEARNED.md#l-062-let-new-packages-age-a-little)).
- Before adding a package, check whether the platform or an installed one already does it, and look at its licence. On 24 December, production dependencies were almost all MIT, ISC or Apache 2.0, with a few under LGPL, EPL, MPL, CC-BY and OFL terms.
- GitHub Actions are pinned to a commit, base images to a digest.

## Settings

All settings come from the environment. Locally the API reads `.env` at the root. On a server they are in `.env` beside `compose.yaml`, readable only by its owner. **Never commit a real value.** CI fails when a setting used in the code is missing here.

### API

| Setting | Needed | Meaning |
| --- | --- | --- |
| `DATABASE_URL` | Yes | PostgreSQL connection |
| `BETTER_AUTH_SECRET` | Yes | At least 32 random characters. Different in every environment. Changing it signs everyone out |
| `BETTER_AUTH_URL` | Yes | Public address of the app |
| `WEB_ORIGIN` | Yes | The same address. Only it may send changes. Also used in email links |
| `PORT` | No | 3001 |
| `SMTP_HOST`, `MAIL_FROM` | No | Both set turns reminder emails on |
| `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` | No | Mail account |
| `REMINDER_EMAIL_EVERY_MS` | No | Time between reminder runs. One hour |
| `ANTHROPIC_API_KEY` | No | Turns Fill from text on. Costs money |
| `ACCESSLOBBY_CLIENT_ID` | No | Turns AccessLobby sign-in on |
| `ACCESSLOBBY_CLIENT_SECRET` | No | Only if AccessLobby asks for one |
| `ACCESSLOBBY_SHORT_RECEIPTS` | No | `on` uses 15-minute receipts even where 12-hour ones are offered. On for staging, to behave like production |
| `ACCESSLOBBY_ISSUER`, `ACCESSLOBBY_API`, `ACCESSLOBBY_WEB` | With the client ID | Its addresses. Set in the compose files |
| `PASSWORD_SIGN_IN` | No | `off` leaves AccessLobby as the only way in |
| `ACCOUNT_DELETION_DAYS` | No | Days between asking for an account to be deleted and removing it. 30 |
| `ACCOUNT_REMOVAL` | No | `on` really removes accounts whose days are over, for good. Off without it. The staging and production compose files set `on`; `off` in a server's `.env` stops it |
| `ACCOUNT_REMOVAL_EVERY_MS` | No | Time between removal runs. One hour |
| `DONLOFT_URL`, `DONLOFT_ISSUER`, `DONLOFT_APP_ID`, `DONLOFT_PRIVATE_KEY` | No | All four turn attachments on |
| `CLEAN_UP_EVERY_MS` | No | Time between [clean-ups](../operations/OPERATIONS.md#what-is-removed-by-itself) of rows past their date. One day |
| `ATTACHMENT_SWEEP_EVERY_MS` | No | Time between clean-ups of removed files. One hour |
| `NODE_ENV` | No | `production` on servers |

### Tracker

| Setting | When | Meaning |
| --- | --- | --- |
| `NEXT_PUBLIC_TRACKER_STORE` | Build | `server` for real accounts. Empty makes the demonstration |
| `PUBLIC_PAGES_FILE` | Build | Another wording file for the [public pages](../PUBLIC-PAGES.md), for a preview or a test. The build passes the wording on as `NEXT_PUBLIC_PAGE_WORDING`; never set that yourself |
| `API_ORIGIN` | Run | Address of the API. `http://127.0.0.1:3001` |
| `WEB_ORIGIN` | Run | Public address |
| `PORT`, `HOST` | Run | 3000, all interfaces |
| `TRUST_PROXY` | Run | Number of proxies in front. Wrong means all visitors share one sign-in limit and one limit for requests without a session |
| `SEARCH_ENGINES` | Run | `on` lets search engines list the [public pages](../PUBLIC-PAGES.md). Live server only |

`apps/web` uses `API_ORIGIN`, `WEB_ORIGIN` and `NODE_ENV` in the same way.

### Servers and tests

| Setting | Where | Meaning |
| --- | --- | --- |
| `HOST` | Server `.env` | Public host name, used by Traefik |
| `IMAGE_TAG` | Server `.env` | Version now running. The deploy script writes it |
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `POSTGRES_PORT` | Server and local | Database container |
| `BACKUP_REMOTE`, `BACKUP_PASSPHRASE_FILE` | Production | Where backups go, and the file that encrypts them |
| `WEB_IMAGE`, `API_IMAGE` | First app's release path | Image digests |
| `TEST_DATABASE_URL` | API end-to-end tests | A throwaway, migrated database |
| `CHROME_PATH` | Browser test | Browser to use when Chrome is not installed |

## Troubleshooting

| You see | Cause and answer |
| --- | --- |
| `WEB_ORIGIN is required`, or the API stops at start | A needed setting is missing. The API refuses to start half-configured |
| "Untrusted origin" (403) | The address in the browser is not exactly `WEB_ORIGIN`. `localhost` and `127.0.0.1` differ |
| "API unavailable" (502) | The API is not running, or `API_ORIGIN` is wrong |
| Your change is not on screen | An old service worker. Close every tab of the app and reload, or rebuild |
| Prisma types are missing | `pnpm prisma:generate` |
| Sample data appears with real accounts expected | Built without `NEXT_PUBLIC_TRACKER_STORE=server` |
| `apps/web/pnpm-lock.yaml` changed | See [Dependencies](#dependencies) |
| End-to-end tests fail with 429 | The sign-up limit. Reuse accounts; do not raise the limit |
| 412 or 428 | See [errors](../architecture/API.md#errors) |

More traps, including delivery ones, are in the [AI agent guide](../knowledge/AI_AGENT_GUIDE.md#traps-that-already-caught-someone).
