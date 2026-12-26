# Knowledge for other teams

For a team that builds something else and wants to profit from what happened here. No knowledge of Tool Tracker is needed. Every statement rests on a lesson or decision you can open.

**In a hurry?** Read [What to do from day one](#what-to-do-from-day-one).

## What to do from day one

| Do | It cost us | More |
| --- | --- | --- |
| Put a nearly empty app on the real server under its real name | Five faults that showed only there | [L-037](LESSONS_LEARNED.md#l-037-measure-on-the-real-host), [L-052](LESSONS_LEARNED.md#l-052-check-registration-rules-before-choosing-an-address) |
| List everything only a person can provide, with lead times | Missing three days before launch | [L-005](LESSONS_LEARNED.md#l-005-ask-for-slow-outside-things-on-the-first-day) |
| Let the server fetch and check its own releases | Two days of silence after a computer went offline | [L-034](LESSONS_LEARNED.md#l-034-let-the-server-fetch-its-own-releases), [L-035](LESSONS_LEARNED.md#l-035-never-run-a-deployment-from-a-personal-computer) |
| Write each owner rule as a named test | A rule lost in a rewrite for two days | [L-004](LESSONS_LEARNED.md#l-004-re-read-the-owners-rule-when-you-build-the-feature-again) |
| Walk through as a stranger and as each role | A blank page and a stranger's photo, with all tests green | [L-021](LESSONS_LEARNED.md#l-021-walk-through-as-every-kind-of-person) |
| Say built, merged, deployed or checked, never "done" | Doubt about what really worked | [L-070](LESSONS_LEARNED.md#l-070-merged-is-not-live) |
| Agree which commands are safe on a shared server | 71 containers of nine teams stopped for up to 36 minutes | [L-040](LESSONS_LEARNED.md#l-040-in-full-a-command-that-only-looks-stopped-everyone) |
| Meet each outside service for real, early | Two sign-in faults that 14 passing tests had hidden | [L-028](LESSONS_LEARNED.md#l-028-a-stand-in-has-no-memory-and-no-clock) |
| Decide what a restore must not bring back | Found by reading another team, not by our own rehearsal | [L-044](LESSONS_LEARNED.md#l-044-a-restore-brings-back-what-people-ended) |
| Decide what a public repository may hold | Cleaning up afterwards | [L-054](LESSONS_LEARNED.md#l-054-a-public-repository-is-public-everywhere) |

## Patterns you can reuse

**The code has no licence yet, so ask the owner before copying it. The ideas are free to use.**

| Pattern | Solves | Look at | Use it when | Watch out |
| --- | --- | --- | --- | --- |
| **Safe writes**: a key on create, a revision on change | Double payments and lost edits on bad connections | [`pipes.ts`](../../apps/api/src/workspaces/pipes.ts), [`problem.ts`](../../apps/api/src/workspaces/problem.ts) | Any API that phones or teams use | Every client must handle a conflict |
| **Added-only ledger** | Money history nobody trusts | [`ledger.ts`](../../apps/api/src/workspaces/ledger.ts) | Payments, stock, points | Restore cannot rewind it |
| **Storage seam** | Turning a prototype into a product without rewriting screens | [`store.ts`](../../apps/tracker/lib/store.ts) | A demonstration comes first | It keeps the prototype's habits, such as loading everything |
| **Feature list per build** | Showing people things that do not save | [`features.ts`](../../apps/tracker/lib/features.ts) | Moving feature by feature | Remove entries when finished |
| **Permissions in one file, hidden means missing** | Leaks through totals, exports and links | [`access.ts`](../../apps/api/src/workspaces/access.ts) | Teams share data | Every query must use it. Test with a second workspace |
| **Versioned forms** | Old records break when a form changes | [`definitions.ts`](../../apps/api/src/workspaces/definitions.ts) | People design their own forms | Calculate totals on the server |
| **Module ownership check** | One big application turning into a knot | [`architecture-check.mjs`](../../deploy/scripts/architecture-check.mjs) | One codebase, several areas | Small enough to read in five minutes; keep it so |
| **Server that deploys itself** | Server keys stored in GitHub | [`deploy.sh`](../../deploy/staging-server/deploy.sh) | One server, public repository | It builds on the server and needs disk space |
| **Backup that proves itself** | Backups that cannot be restored | [`backup.sh`](../../deploy/production-server/backup.sh) | Any PostgreSQL | Keep the passphrase elsewhere |
| **AI that must quote** | Invented values | [`drafts.ts`](../../apps/api/src/workspaces/drafts.ts) | Reading facts out of text | It misses what is not written |
| **Off until configured** | Work blocked by missing accounts | [`mail.ts`](../../apps/api/src/mail.ts) | Any outside service | "Built" is not "works" |
| **Documents checked against code** | Pages that go stale | [`docs-check.mjs`](../../deploy/scripts/docs-check.mjs) | Any repository | It checks presence, not truth |

## Good practice that worked

- **One small, reversible change per pull request,** with its way back written down. 45 were merged between 17 and 23 December.
- **Ask the owner in outcomes,** two or three with one recommended ([L-003](LESSONS_LEARNED.md#l-003-give-the-owner-the-trade-off-not-the-technology)).
- **Reproduce, fix, reproduce** ([L-023](LESSONS_LEARNED.md#l-023-reproduce-first-then-fix-then-reproduce-again)).
- **Break a release on purpose** before you need the way back ([L-024](LESSONS_LEARNED.md#l-024-rehearse-the-bad-day)).
- **One owner for each shared file** when several people or agents work at once ([L-074](LESSONS_LEARNED.md#l-074-one-owner-for-each-shared-file)).

## What to avoid

- Two copies of the same business rule ([L-012](LESSONS_LEARNED.md#l-012-one-rule-written-twice-will-drift)).
- Calling something ready because it passed against your own stand-in ([L-020](LESSONS_LEARNED.md#l-020-a-stand-in-proves-your-code-not-the-connection)).
- A release process heavier than the product needs. Much of our November pipeline is unused.
- Auto-merge together with an "up to date" rule, without looking again ([L-030](LESSONS_LEARNED.md#l-030-auto-merge-waits-for-ever-when-branches-must-be-up-to-date)).
- Generic names on a shared server ([L-036](LESSONS_LEARNED.md#l-036-generic-names-collide-on-shared-servers)).
- A contract file nobody compares with the code ([L-027](LESSONS_LEARNED.md#l-027-a-contract-nobody-compares-with-the-code-will-drift)).

## Universal or only ours

| True almost anywhere | Depends on your situation | Only ours |
| --- | --- | --- |
| Safe writes, second-person tests, rehearsed restore, honest words, early server, early list of needs | One application instead of services: right for a small team and one database. Building on the server: right for one server. No required reviewer: a risk we accept for speed | Two frontends at once, `#/` addresses, the November release path, AccessLobby and DonLoft |

## What you need to follow along

| To reuse | Know | Have |
| --- | --- | --- |
| The API patterns | TypeScript, HTTP basics, SQL transactions | PostgreSQL; any framework will do |
| The delivery patterns | Shell, Docker Compose, systemd timers | One Linux server, GitHub Actions |
| The quality gate and document check | Reading a small Node script | Node 24 |
| The working method | Nothing | An owner who answers questions about direction |

Standards we measure ourselves against, with honest gaps: [assessment](../standards/STANDARDS_ASSESSMENT.md).

## Verified lesson or assumption?

A lesson in [Lessons learned](LESSONS_LEARNED.md) describes something that happened here. Its advice worked here, or is what we would do next time; it says which. These are still assumptions, not lessons:

- That people outside the team find the product easy. Nobody has watched them.
- That the thresholds for "too slow" or "too big" are right. They are guesses.
- That a merge queue would have solved our waiting. We have not tried one.
- That one shared rule package is worth its cost. It is what we recommend, not what we did.
