# Known issues and technical debt

First checked at `602378c` on 2026-12-23, last reviewed at `744a2b3` on 2026-12-26. Experience problems have `EA-` numbers in the [experience audit](../quality/EXPERIENCE-AUDIT.md) and launch blockers are in [launch status](../handoff/LAUNCH-STATUS.md); neither is repeated here. Numbers are never reused. When one is fixed, change its status and link the pull request.

This is a public page. Security gaps are described by effect only; give details to the owner privately.

## Does not match what was asked

| No. | Issue | Evidence | Status |
| --- | --- | --- | --- |
| KI-01 | Until 24 December, a member could remove an item they added to a new collection, showing a collection and letting others add shared one switch, and there were no collection comments. The owner's rule of 17 December says otherwise | [`collections.service.ts`](../../apps/api/src/workspaces/collections.service.ts), `setItem`; PRs 23 and 55 | Fixed on 24 December. Only the collection's owner edits, deletes or removes items, with separate switches for adding and comments, enforced in the API |

## Built but not proven

| No. | Issue | Status |
| --- | --- | --- |
| KI-02 | Email reminders, Fill from text and file attachments have run only against stand-ins | Open. Each waits for an account. AccessLobby sign-in left this list on 24 December: it passed on staging with the real service. It has not run on the live site |
| KI-03 | The production package was rehearsed on a throwaway machine, not on the real server, domain or certificate | Open. The address and sign-in registration are ready. Waited on 25 December for backup storage off the server |

## Limits that will be felt as use grows

| No. | Issue | Effect | Status |
| --- | --- | --- | --- |
| KI-04 | [`serverStore.ts`](../../apps/tracker/lib/serverStore.ts) loads every item at the start | The answer grows with the workspace: about 45 KB for 500 tools and 500 subscriptions | Eased on 28 December: one answer for each workspace instead of one request for each subscription, and nothing again until something changes ([TD-17](TECHNICAL_DECISIONS.md#td-17-one-answer-for-a-whole-workspace)). Loading each list when it is opened is still to do for very large workspaces |
| KI-05 | AI limits and similar counters are kept in memory | They restart with the app and are not shared between copies of it | Open; fine with one copy |
| KI-06 | Sign-in uses its own small set of database connections ([`auth.ts`](../../apps/api/src/auth/auth.ts)) beside the main one | Two limits to tune | Open, low |

## Gaps in protection against our own mistakes

| No. | Issue | Status |
| --- | --- | --- |
| KI-07 | Separation between workspaces rests on application code only | Open |
| KI-08 | Billing, expense and visibility rules exist in both the tracker and the API with nothing comparing them | Open |
| KI-09 | One automated browser journey only, the first visit with accessibility checks. Payments, approvals and repeating rows are not walked on screen in CI | Partly fixed on 24 December by [PR 71](https://github.com/WB-DevWorld/Tool-Tracker/pull/71) |
| KI-10 | The "Quality gate" workflow runs on every pull request but is not one of the checks the branch rules require, so a failed gate does not stop a merge | Open. Changing branch rules is the owner's decision |
| KI-11 | Only part of what is private can be recognised automatically. The document check finds keys, tokens, email addresses, server addresses and personal folder paths in documents, not names, business figures or descriptions of security gaps, and it does not read pull request text | Partly fixed on 24 December by [`docs-check.mjs`](../../deploy/scripts/docs-check.mjs) |

## Delivery

| No. | Issue | Effect | Status |
| --- | --- | --- | --- |
| KI-12 | The staging deployer does not retry a commit that failed once ([`deploy.sh`](../../deploy/staging-server/deploy.sh)) | After a temporary fault, staging stays on the old version until a new commit | Open |
| KI-13 | Auto-merge does not update a branch that falls behind | Green pull requests can wait for ever | Open |
| KI-14 | A document change runs the full 16-minute CI | Slow queues | Open |
| KI-15 | Merged branches are not deleted; 85 remained on 24 December | Hard to see what is active | Open |
| KI-16 | Three dependency updates wait: TypeScript 7 ([PR 6](https://github.com/WB-DevWorld/Tool-Tracker/pull/6)) and Node 26 ([39](https://github.com/WB-DevWorld/Tool-Tracker/pull/39), [40](https://github.com/WB-DevWorld/Tool-Tracker/pull/40)) fail CI | Major updates pile up | Open. Nine others merged on 24 December |
| KI-25 | The API's health check answers without testing the database | A broken database connection can look healthy | Fixed on 25 December: `/api/v2/health` asks the database and answers 503 when it can't. The containers keep the plain check |
| KI-26 | Logs stay on each server. Nothing collects them. A phone alarm for the live site is ready in `deploy/alarm` and starts with the first production install | A fault that isn't an outage may be noticed by people before us | Partly fixed on 28 December: failures, also crashes of the page in the browser, are kept under the number people see ([how to look one up](../operations/OPERATIONS.md#find-an-error-by-its-number)). Nothing sends a message about them yet |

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
| KI-22 | The changelog had nothing after v0.1.4 | Fixed on 24 December |
| KI-23 | [`openapi.json`](../../apps/tracker/docs/openapi.json) is a draft that no longer matches: 23 working operations are missing and 11 were never built. [API](../architecture/API.md) lists the real routes and is checked by CI | Open. Generate the contract from the code, or remove the draft |
| KI-24 | The public repository has no licence, so nobody may legally reuse the code | Open. Owner's decision |

## People's data

| No. | Issue | Status |
| --- | --- | --- |
| KI-29 | If a release's database migration failed, `deploy.sh` left no version running and could not go back by itself | Repaired on 26 December ([L-046](LESSONS_LEARNED.md#l-046-rehearse-the-release-whose-migration-fails)): both scripts run the migrations first and stop there if they fail. Rehearsed with the real images. Staging's server uses it since 27 December |
| KI-30 | A started AccessLobby sign-in is remembered for 30 minutes, exactly as long as the link in AccessLobby's email works. Someone who uses the link in its last minutes comes back too late and must start again | Open; R-24 |
| KI-31 | "Today" is not the same everywhere. The server uses the workspace's time zone for payments, the payment form uses the device's, and fill from text uses UTC. Around midnight, someone in another time zone can be offered a payment date that the server refuses. Read in the code, not tried | Open; R-26 |
| KI-32 | The page server could stop when a visitor left just before an answer arrived | Fixed in [PR 124](https://github.com/WB-DevWorld/Tool-Tracker/pull/124), on staging and `main` since 29 December ([L-093](LESSONS_LEARNED.md#l-093-test-with-the-version-you-ship)) |
| KI-33 | The page server closes an idle connection after about 6 seconds (measured with its default settings). Traefik in front of it keeps such a connection for up to 90 seconds by its documentation. A request sent at just that moment can fail with an error 502. Not seen here so far | Repaired on 29 December (R-29): the page server now waits 120 seconds. In `staging` since 31 December ([PR 133](https://github.com/WB-DevWorld/Tool-Tracker/pull/133)) |
| KI-34 | The page server did not react to the stop signal, so at each release Docker ended it by force after 10 seconds. Someone who saved at just that moment got no answer, and the save may or may not have arrived. Tried on a local copy, not on a server ([L-096](LESSONS_LEARNED.md#l-096-try-how-your-server-stops)) | Repaired on 30 December (R-30): it finishes the running answers and ends by itself. In `staging` since 31 December ([PR 133](https://github.com/WB-DevWorld/Tool-Tracker/pull/133)). It stopped for the first time with this on 1 January; how it ended stands only in the server's log, which nobody has read yet |
| KI-35 | Once it has been used, the API needs 8 to 10 seconds to stop as a container's first program, and Docker ends it by force after 10. Running answers still arrived in our trial; the wait makes each release longer. Tried with the real API and Node 24 on a local copy, not in Docker | Repaired on 31 December (R-31): 0.1 instead of 10.1 seconds in the same trial, and a test guards it. On staging since 1 January ([PR 139](https://github.com/WB-DevWorld/Tool-Tracker/pull/139)). It works for the first time at the release after that one |
| KI-36 | Leaving a form with unsaved changes, and mapping an import again, ask with the browser's own `confirm()`. The CETECH shop's team saw such a question answer itself with yes while Enter was held down, so typed text could be lost. Read in our code, not tried | Open; R-32 |
| KI-37 | Dependabot looks for new base images for `apps/web` and `apps/api`, but not for `apps/tracker`. A test wants the same image in all three, so a proposal for one alone fails its checks, and nobody is told about the tracker's | Repaired on 2 January (R-34). Dependabot reads its settings from `main`, so it works from the first weekly run after they arrive there |
| KI-28 | After a restore, members removed, links closed and data deleted since the backup are back. Nothing outside the database records them, so if it is lost they must be checked by hand | Open. [Steps by hand](../BACKUP-RESTORE.md#what-a-restore-brings-back); R-20 |
| KI-27 | A person could not delete their account in the app | Built on 28 December ([what goes and what stays](../security/SECURITY_AND_PRIVACY.md#deleting-an-account)). The owner confirmed the rule on 29 December, and removing is on |
