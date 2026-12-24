# Tool Tracker

Tool Tracker keeps a person's or a team's software tools, subscriptions, expenses and records in one place, with renewals, approvals and reminders. It answers: what do we have, what is due, who pays, who acts next, and what proves it?

**Find anything:** [project knowledge index](PROJECT_KNOWLEDGE_INDEX.md). **What is live today:** [launch status](docs/handoff/LAUNCH-STATUS.md).

## What it does

- **Tools and subscriptions** with costs, renewals, part payments and a payment history that cannot be edited.
- **Records and expenses** from forms you design yourself, with earlier versions and approvals.
- **Teams** with supervisors, staff and viewers, branches, and handover when someone leaves.
- **Collections, calendar, reminders and insights**, import, backup and restore.
- **Built and switched off until their accounts exist:** AccessLobby sign-in, file attachments through DonLoft, reminder emails, and filling a form from pasted text with AI.

## How it is built

```mermaid
flowchart LR
  B[Browser] --> T["apps/tracker<br/>Next.js, static"] -->|same address| A["apps/api<br/>NestJS"] --> D[(PostgreSQL)]
```

| Part | What it is |
| --- | --- |
| [`apps/tracker`](apps/tracker/README.md) | The product frontend |
| [`apps/api`](apps/api/README.md) | The API. `/api/v2` serves the tracker, `/api/v1` the first app |
| [`apps/web`](apps/web/README.md) | The first frontend. Kept working until it is retired; nothing new goes here |
| `deploy` | Servers, delivery scripts and their tests |
| `docs` | [Architecture](docs/architecture/ARCHITECTURE.md), [operations](docs/operations/OPERATIONS.md), [knowledge](docs/knowledge/README.md) and more |

## Try it in five minutes

Needs Node.js 24 and pnpm 11.5.3 (`corepack enable`).

```bash
pnpm install --frozen-lockfile
pnpm dev:tracker
```

This opens the demonstration, with sample data kept in your browser. To run it with real accounts and a database, follow the [development guide](docs/engineering/DEVELOPMENT.md#run-the-real-product).

```bash
pnpm lint && pnpm typecheck && pnpm test     # needs no database
node --test deploy/tests/*.test.mjs          # delivery and documentation checks
```

## Where to go next

| You are | Start with |
| --- | --- |
| A new developer | [Development guide](docs/engineering/DEVELOPMENT.md), then [contributing](CONTRIBUTING.md) |
| An AI agent | [Working agreement](AGENTS.md), then the [agent guide](docs/knowledge/AI_AGENT_GUIDE.md) |
| Running a server | [Operations](docs/operations/OPERATIONS.md) |
| From another team | [Knowledge for other teams](docs/knowledge/TEAM_KNOWLEDGE_TRANSFER.md) |
| New to the product | [Overview](docs/project/OVERVIEW.md) and [glossary](docs/project/GLOSSARY.md) |
| Reporting a weakness | [Security](SECURITY.md). Never in a public issue |

`main` is the stable branch. Work goes to `staging` by pull request, and staging deploys itself once CI passes ([operations](docs/operations/OPERATIONS.md#from-change-to-staging)).

The repository has no licence yet. Ask the owner before reusing its code.
