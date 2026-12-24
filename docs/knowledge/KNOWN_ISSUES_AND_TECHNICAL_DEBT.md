# Known issues and technical debt

Checked against the `staging` branch at `602378c` on 2026-12-23. Experience problems have `EA-` numbers in the [experience audit](../quality/EXPERIENCE-AUDIT.md) and launch blockers are in [launch status](../handoff/LAUNCH-STATUS.md); neither is repeated here. Numbers are never reused. When one is fixed, change its status and link the pull request.

This is a public page. Security gaps are described by effect only; give details to the owner privately.

## Does not match what was asked

| No. | Issue | Evidence | Status |
| --- | --- | --- | --- |
| KI-01 | Until 24 December, a member could remove an item they added to a new collection, showing a collection and letting others add shared one switch, and there were no collection comments. The owner's rule of 17 December says otherwise | [`collections.service.ts`](../../apps/api/src/workspaces/collections.service.ts), `setItem`; PRs 23 and 55 | Fixed on 24 December. Only the collection's owner edits, deletes or removes items, with separate switches for adding and comments, enforced in the API |

## Built but not proven

| No. | Issue | Status |
| --- | --- | --- |
| KI-02 | Email reminders, Fill from text and AccessLobby sign-in have run only against stand-ins | Open. Each waits for an account |
| KI-03 | The production package was rehearsed on a throwaway machine, not on the real server, domain or certificate | Open. Waits for a web address and backup storage |

## Limits that will be felt as use grows

| No. | Issue | Effect | Status |
| --- | --- | --- | --- |
| KI-04 | [`serverStore.ts`](../../apps/tracker/lib/serverStore.ts) loads every item at the start, 100 per request | Opening slows with size | Open |
| KI-05 | AI limits and similar counters are kept in memory | They restart with the app and are not shared between copies of it | Open; fine with one copy |
| KI-06 | Sign-in uses its own small set of database connections ([`auth.ts`](../../apps/api/src/auth/auth.ts)) beside the main one | Two limits to tune | Open, low |

## Gaps in protection against our own mistakes

| No. | Issue | Status |
| --- | --- | --- |
| KI-07 | Separation between workspaces rests on application code only | Open |
| KI-08 | Billing, expense and visibility rules exist in both the tracker and the API with nothing comparing them | Open |
| KI-09 | No automated browser journey in CI, and `axe-core` is installed but unused | Open |
| KI-10 | The "Quality gate" workflow runs on every pull request but is not one of the checks the branch rules require, so a failed gate does not stop a merge | Open. Changing branch rules is the owner's decision |
| KI-11 | No automatic check stops private details entering this public repository, beyond secret scanning | Open |

## Delivery

| No. | Issue | Effect | Status |
| --- | --- | --- | --- |
| KI-12 | The staging deployer does not retry a commit that failed once ([`deploy.sh`](../../deploy/staging-server/deploy.sh)) | After a temporary fault, staging stays on the old version until a new commit | Open |
| KI-13 | Auto-merge does not update a branch that falls behind | Green pull requests can wait for ever | Open |
| KI-14 | A document change runs the full 16-minute CI | Slow queues | Open |
| KI-15 | Merged branches are not deleted; about 90 remain | Hard to see what is active | Open |
| KI-16 | 12 dependency updates wait. TypeScript 7 and Node 26 fail CI | Urgent updates are harder to notice | Open |

## Old parts still carried

| No. | Issue | Status |
| --- | --- | --- |
| KI-17 | `apps/web` and `/api/v1` are maintained beside their replacements | Open. Owner decides when to retire |
| KI-18 | No migration copies tools and collections from the first API's tables to the new ones, and the tracker cannot reach the old API | Open. Must be settled before KI-17 |
| KI-19 | The November release path (`deploy/dokploy`, signed manifests, `release.yml`) covers the old stack, not the tracker | Open |
| KI-20 | Very large files: `Tracker.tsx` 2,096 lines, `RecordFields.tsx` 1,383, `WorkspaceApp.tsx` 1,382, `Team.tsx` 1,323, `records.service.ts` 1,301, `serverStore.ts` 1,300 | Open |

## Documents

| No. | Issue | Status |
| --- | --- | --- |
| KI-21 | README and implementation status still described the old app and an insecure collection rule fixed on 17 December | Fixed with the first version of these pages |
| KI-22 | The changelog has nothing after v0.1.4 | Open |
