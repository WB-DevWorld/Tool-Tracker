# Architecture

What the system is made of, how the parts talk, and the rules that hold it together. Checked against the code at `7c3330a` on 2026-12-24. For why it is shaped this way, see [technical decisions](../knowledge/TECHNICAL_DECISIONS.md).

Related: [database](DATABASE.md) · [API](API.md) · [integrations](INTEGRATIONS.md) · [delivery and operations](../operations/OPERATIONS.md)

## The system in one picture

```mermaid
flowchart LR
  P[Person's browser] -->|HTTPS| T[Traefik]
  T --> W["Tracker server<br/>apps/tracker/scripts/serve.mjs"]
  W -->|static pages| P
  W -->|/api/auth and /api/v2 only| A["API<br/>apps/api, NestJS"]
  A --> D[(PostgreSQL 17)]
  A -.->|off until configured| L[AccessLobby sign-in]
  A -.->|off until configured| F[DonLoft files]
  A -.->|off until configured| M[SMTP email]
  A -.->|off until configured| C[Claude, Fill from text]
```

Solid lines are in use. Dotted lines are built and tested against stand-ins, and switched off ([integrations](INTEGRATIONS.md)).

There are two applications in the repository. The picture shows the current one. The first app is still built and tested beside it:

| Part | Role | State |
| --- | --- | --- |
| `apps/tracker` | The product frontend. Next.js, exported to static files, `#/` addresses | Current |
| `apps/api`, `src/workspaces` | `/api/v2`, which serves the tracker | Current |
| `apps/api`, `src/tools`, `collections`, `links` | `/api/v1`, which serves the first app | Kept working, nothing new |
| `apps/web` | The first frontend. Next.js with server rendering | Kept working, to be retired ([KI-17](../knowledge/KNOWN_ISSUES_AND_TECHNICAL_DEBT.md)) |

Staging runs PostgreSQL, the API and the tracker. It does not run `apps/web`.

## Technology

Exact versions are in the `package.json` files and `pnpm-lock.yaml`, which win over this table.

| Layer | Choice | Notes |
| --- | --- | --- |
| Runtime | Node 24 (`.node-version`), pnpm 11.5.3 | Node 26 updates fail CI and wait |
| Tracker | Next.js 16.5, React 19, TypeScript 5.9, `idb`, `fflate`, Lucide icons, Inter | Plain CSS files; no CSS framework |
| API | NestJS 12, TypeScript 6, class-validator, Better Auth, `jose`, `@nestjs/mail`, `@nestjs/ai` | ES modules only |
| Data | PostgreSQL 17, Prisma 7 | Generated client in `src/generated/prisma`, not committed |
| First app | Next.js 16.4, Tailwind 4, shadcn | |
| Tests | Vitest and Supertest (API), Node's test runner (tracker, web, deploy), Playwright core with axe (browser) | [Testing](../engineering/TESTING.md) |
| Delivery | GitHub Actions, Docker, Traefik, systemd | [Operations](../operations/OPERATIONS.md) |

## The tracker

| Layer | Where | What it does |
| --- | --- | --- |
| Entry page | `app/page.tsx` | Chooses welcome, sign-in, a shared collection or the workspace |
| Screens | `components/` | `WorkspaceApp.tsx` is the shell, `Tracker.tsx` the lists and detail, `Team.tsx` the team area |
| Rules | `lib/finance.ts`, `expenses.ts`, `obligations.ts`, `schedule.ts`, `fields.ts`, `team.ts` | Billing, dates, forms and visibility, with no browser or network code |
| Storage seam | `lib/store.ts` | The only way screens load and save |
| Browser store | `lib/model.ts` | IndexedDB, for the demonstration build |
| Server store | `lib/serverStore.ts` | Turns a saved state into `/api/v2` calls |
| Feature list | `lib/features.ts` | Which views a real-user build shows |
| Server | `scripts/serve.mjs` | Serves files, compresses them, forwards the API, passes the visitor's address |

One build setting makes two products:

| Build | `NEXT_PUBLIC_TRACKER_STORE` | Data | Used for |
| --- | --- | --- | --- |
| Demonstration | empty | Sample data in the browser | Reviews and `pnpm dev:tracker` |
| Real-user | `server` | `/api/v2` with real accounts | Staging and production |

Always say which build you tested. A feature can work in one and be missing in the other.

**Loading.** The server store reads the person's personal workspace and one team workspace before the first screen, each in one answer (`snapshot`). When the page comes back to the front it asks again, and the server sends nothing unless something changed ([TD-17](../knowledge/TECHNICAL_DECISIONS.md#td-17-one-answer-for-a-whole-workspace)). The answer still grows with size ([KI-04](../knowledge/KNOWN_ISSUES_AND_TECHNICAL_DEBT.md)). A person in several teams has one of them open at a time and changes it in the workspace menu; the browser remembers the choice. Reminders in the app cover the open team and the personal workspace, emails cover all of them.

**Offline.** `scripts/precache.mjs` writes a service worker that keeps the app's own files. API answers are never cached. A real-user build without a connection shows "Tool Tracker is unreachable".

## The API

One NestJS application divided into modules, inspired by Medusa. Each module owns its tables.

| Module | Owns | May be used by others through |
| --- | --- | --- |
| `auth` | Accounts, sessions, AccessLobby links | `auth/public.ts` |
| `accounts` | Requests to delete an account, and the removal, which asks each module to let go of its part | None |
| `tools`, `collections` | The first app's catalogue | their `index.ts` |
| `links` | Which tool is in which collection (first app) | nothing |
| `workspaces` | Everything under `/api/v2` | `index.ts` |

[`architecture-check.mjs`](../../deploy/scripts/architecture-check.mjs) enforces this in CI: every table has an owner, no database relation crosses modules, and other modules are imported only through `index` or `public`. A user is therefore stored as a plain ID outside `auth`.

Inside `workspaces`, files follow one pattern: `*.controller.ts` reads the request, `*.service.ts` does the work in a transaction, and rule files (`access.ts`, `ledger.ts`, `expenses.ts`, `definitions.ts`, `followups.ts`, `reminders.ts`, `drafts.ts`) hold decisions with no database code, so they can be tested alone.

Four jobs run inside the API process on a timer: reminder emails (hourly, only when email is set up), the clean-up of removed files (hourly, only when DonLoft is set up), removing accounts whose waiting period is over (hourly, only when switched on) and the [daily clean-up](../operations/OPERATIONS.md#what-is-removed-by-itself) of rows nobody can use any more. There is no queue and no separate worker.

## How data moves

**Saving a change**

```mermaid
sequenceDiagram
  participant S as Screen
  participant V as serverStore
  participant A as API
  participant D as PostgreSQL
  S->>V: save(next state)
  V->>A: PUT item, If-Match "4"
  A->>A: session, membership, role, branch, assignee
  A->>D: one transaction: item at revision 5 + activity line
  alt someone saved first
    A-->>V: 412 STALE_REVISION
    V-->>S: Show the conflict, keep what was typed
  else saved
    A-->>V: item at revision 5
  end
```

**Paying a bill.** `POST .../settlements` adds one ledger line, works out what is still owed and, when the period is settled, moves the due date in the same transaction. The tracker then reads the item back, because the server changed more than it was asked to ([L-014](../knowledge/LESSONS_LEARNED.md#l-014-after-the-server-acts-read-its-answer-back)).

**Signing in.** The browser calls `/api/auth/*` on its own address. The tracker's server refuses a foreign origin, replaces forwarded headers with its own and passes the call on. Better Auth sets a first-party cookie. With AccessLobby on, each session is also checked with that service ([plan and behaviour](../identity/ACCESSLOBBY-SIGN-IN-PLAN.md)).

**Approving a record.** Submit, then approve or return. A submission names the record's revision, so what was approved is fixed. After approval only follow-up progress and completed rounds change.

**Attaching a file.** The browser sends the file to our API, which checks the person's right to the item and stores the bytes in DonLoft. Our database keeps the file and version identity ([attachments](../ATTACHMENTS.md)).

**Sharing a collection.** A link with a random token shows the collection's name and its tools' names and categories, without sign-in. Nothing else is returned.

## Rules that must not be broken

1. The server decides permissions. Hiding a button is a courtesy.
2. What a person may not see answers 404, exactly like something that does not exist.
3. Creating needs an `Idempotency-Key`; changing needs `If-Match`.
4. Payments are added or reversed, never edited.
5. A published form version never changes.
6. An activity line is written in the same transaction as the change.
7. An outside service is off until its settings exist. Email and file storage show that they are not set up yet, as the owner asked on 17 December; the screens hide the others.
8. A real-user build shows a feature only when the server saves it.

## Weak points to know about

Separation between workspaces rests on application code (KI-07). Billing and visibility rules exist in both the tracker and the API (KI-08). Counters and timers live in one API process, so a second copy would need them moved (KI-05). Six files are over 1,300 lines (KI-20). All are in [known issues](../knowledge/KNOWN_ISSUES_AND_TECHNICAL_DEBT.md).
