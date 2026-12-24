# AI agent guide

For an AI agent, or a developer, continuing this project with no earlier context. [AGENTS.md](../../AGENTS.md) holds the binding working agreement; this page is the practical companion. If they differ, AGENTS.md wins.

## Read first, in this order

1. [AGENTS.md](../../AGENTS.md), and [apps/api/AGENTS.md](../../apps/api/AGENTS.md) if you touch the API.
2. [Launch status](../handoff/LAUNCH-STATUS.md): what is live and what is blocked.
3. [Queue](../handoff/QUEUE.md): what to take next.
4. [Decision log](../handoff/DECISIONS_LOG.md): what the owner has settled.
5. [Known issues](KNOWN_ISSUES_AND_TECHNICAL_DEBT.md), then the ten lessons at the top of [Lessons learned](LESSONS_LEARNED.md).

Then check the open pull requests and both branches. Documents can be a day old.

## The system in one minute

| Part | What it is |
| --- | --- |
| `apps/tracker` | **The product frontend.** Next.js static build, `#/` addresses |
| `apps/api` | NestJS API. `/api/v2` (in `src/workspaces`) serves the tracker; `/api/v1` serves the old app |
| `apps/web` | The old frontend. Keep it working; add nothing |
| `apps/api/prisma` | PostgreSQL schema and migrations |
| `deploy/staging-server`, `deploy/production-server` | How the current stack is run |
| `deploy/dokploy`, `release.yml` | The old stack's release path |

Two builds of the tracker matter. The **demonstration** build keeps sample data in the browser. The **real-user** build (`NEXT_PUBLIC_TRACKER_STORE=server`) uses the API. A feature can work in one and be missing in the other; always say which one you tested.

## How to add or change a feature

1. **Find the owner's rule.** Search the decision log and the first API. Do not take the prototype's behaviour as the rule ([L-004](LESSONS_LEARNED.md#l-004-re-read-the-owners-rule-when-you-build-the-feature-again)).
2. **Branch from the latest `staging`.**
3. **Server first:** an additive migration, rules in a pure file, permission through [`access.ts`](../../apps/api/src/workspaces/access.ts), `Idempotency-Key` on create, `If-Match` on change.
4. **Then the store:** [`serverStore.ts`](../../apps/tracker/lib/serverStore.ts). Read back what the server changed.
5. **Then switch it on** in [`features.ts`](../../apps/tracker/lib/features.ts).
6. **If the rule also exists in `apps/tracker/lib`,** change both and test both with the same examples.
7. **Walk through it** in a browser with the real API: create, save, reload, edit, save, and as a second person.
8. **Update** the queue, implementation status and any page that describes the old behaviour, in the same pull request.

## Commands

```bash
corepack enable && pnpm install --frozen-lockfile
pnpm typecheck && pnpm lint && pnpm test   # includes the tracker build and offline check
pnpm --dir apps/api test:e2e               # needs PostgreSQL and a migrated database
pnpm --dir apps/tracker test:e2e           # first visit in a browser; see docs/quality/FIRST-VISIT-CHECK.md
node --test deploy/tests/*.test.mjs
```

[ci.yml](../../.github/workflows/ci.yml) shows the exact services and settings the tests need.

## Pull requests

- Target `staging`. Only a promotion targets `main`.
- Fill in all ten lines of the quality gate. Accepted answers are exactly `Verified`, `Failed`, `Unknown` or `N/A`, each with a note. "Not applicable" is rejected.
- The branch must be current. Auto-merge will **not** update it for you. Come back and confirm the merge.
- If an unrelated security check fails everywhere, look for a new advisory and an existing fix before patching.
- Merging to `staging` deploys it. Group small document changes so the server does not rebuild for each.

## Ask the owner before

Changes to access, ownership, stored data rules, public contracts, cost, live environments or product direction. Anything on production. Branch rules. A registration or account with an outside service. Offer two or three outcomes in plain words and recommend one.

## Do not

- Commit credentials, server addresses, personal names, business figures or details of an open security gap. The repository is public, including pull request text.
- Weaken a check, limit or test to get a green result.
- Say *live* for something merged, or *works* for something tested only against a stand-in.
- Edit another thread's branch or the launch status file while another thread owns it.
- Change another product's repository because a message mentioned it.

## Traps that already caught someone

| You see | It is probably |
| --- | --- |
| End-to-end tests fail with 429 | The sign-up limit. Reuse accounts |
| The API answers, but with someone else's data or format | A shared network name. Check which app answered |
| Every visitor is locked out after a few wrong passwords | `TRUST_PROXY` not set to the number of proxies in front |
| A saved date jumps back after a payment | The client saved its old copy over the server's change |
| A record with repeating rows will not save | The hidden row ID (`_rowId`) |
| Staging does not update after a merge | CI on the push failed, or that commit failed once and will not be retried |
| "Permission denied" on a server that should accept you | Your command is not using the key agent that holds the key |
| 412 or 428 from the API | Someone changed the item, or `If-Match` is missing. Reload; never remove the check |

## When you finish

State what was built, merged, deployed and checked as four separate things. Record anything a newcomer would have to rediscover in [Lessons learned](LESSONS_LEARNED.md) or [Known issues](KNOWN_ISSUES_AND_TECHNICAL_DEBT.md), and leave the next step started or written in the queue.
