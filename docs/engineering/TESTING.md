# Testing

What is tested, how to run it, and what no test covers.

## The suites

| Suite | Command | Needs | Covers |
| --- | --- | --- | --- |
| API rules | `pnpm --dir apps/api test` | Nothing | Ledger, access, templates, schedules, services with stand-ins |
| API end to end | `pnpm --dir apps/api test:e2e` | Built API, migrated PostgreSQL in `TEST_DATABASE_URL` and `DATABASE_URL` | Real HTTP and database: accounts, permissions on every route, payments, approvals, AccessLobby and DonLoft against stand-ins |
| Tracker | `pnpm --dir apps/tracker test` | Nothing | Billing, forms, imports, backup, server store, the small server |
| Tracker build | `pnpm --dir apps/tracker verify` | Nothing | Types, tests, static build, offline files |
| First visit | `pnpm --dir apps/tracker test:e2e` | Real-user build, built API, PostgreSQL, Chrome | A newcomer's journey in a browser on phone and desktop sizes, with axe accessibility checks, a first item from one question and a short form, and a last day to cancel from form to calendar ([details](../quality/FIRST-VISIT-CHECK.md)) |
| Public pages | Part of `test:e2e`, in a build that has them ([how](../PUBLIC-PAGES.md#looking-at-wording-before-it-is-approved)) | The same | The welcome and security pages with and without scripts, on phone and desktop sizes. They run in CI; a build without the wording skips them |
| First app | `pnpm --dir apps/web test` | Nothing | Its proxy |
| Delivery | `node --test deploy/tests/*.test.mjs` | Nothing | Deploy scripts, release rules, architecture check, quality gate, documentation check, [storage report](../../deploy/storage-report/README.md#tests) |
| Containers | `node deploy/scripts/verify-containers.mjs` and the other `verify-*` scripts | Docker | Images, migrations, restart, backup and restore of the first app's stack |

A new `/api/v2` route fails `apps/api/test/permissions.e2e-spec.ts` until it is listed there with the answer that each kind of person gets.

`pnpm lint && pnpm typecheck && pnpm test` runs what needs no database. **Never point a test at staging or production:** the end-to-end tests create accounts, and `STORAGE_DOCKER_TESTS=1` creates and removes images.

## Last complete run

VERIFIED on 2026-12-24 at `7c3330a`, on a Linux workspace with Node 24.22.3 and PostgreSQL 16:

| Suite | Passed |
| --- | --- |
| API rules | 106 of 106 |
| API end to end | 48 of 48 |
| Tracker | 191 of 191 |
| First visit | 2 of 2 |
| First app | 4 of 4 |
| Delivery | 37 of 37 |

Types, lint, architecture check, all four builds and the offline check passed too. Container scripts were not run there because Docker was not available; CI runs them. CI uses PostgreSQL 17, as the servers do. The latest results are always in [GitHub Actions](https://github.com/WB-DevWorld/Tool-Tracker/actions/workflows/ci.yml).

## What to test for a change

| You changed | Test at least |
| --- | --- |
| A rule | A table of examples, including the refusals. If the rule exists in both tracker and API, the same table on both |
| An endpoint | Success, repeat with the same key, stale revision, wrong role, another workspace |
| Anything that saves | The full round trip: create on screen, save, reload, edit, save ([L-016](../knowledge/LESSONS_LEARNED.md#l-016-small-identifiers-get-lost-in-translation)) |
| A list, total, export or link | That a second person cannot see too much |
| A screen | Phone width, keyboard, both themes, empty, failed and slow states |
| A deployment script | A deliberate failure and the way back |
| An owner's rule | One test named after the rule ([L-004](../knowledge/LESSONS_LEARNED.md#l-004-re-read-the-owners-rule-when-you-build-the-feature-again)) |

Fix a fault by reproducing it in a test first. Never delete, skip or loosen a test to get a green result.

## What is not covered

- The real AccessLobby, DonLoft, mail and AI services (KI-02).
- The production server (KI-03).
- Browser and server copies of the same rule are not compared (KI-08).
- One browser journey only. Payments, approvals and repeating rows are tested through the API, not on screen in CI.
- Safari, Firefox, real phones and screen readers.
- Speed under load on staging or a live server. One load test was run by hand on a local copy, on 31 December 2026 ([PR 134](https://github.com/WB-DevWorld/Tool-Tracker/pull/134)); none runs in CI.
- Coverage is not measured in CI. `pnpm --dir apps/api test:cov` shows it for the API.

Numbers refer to [known issues](../knowledge/KNOWN_ISSUES_AND_TECHNICAL_DEBT.md).
