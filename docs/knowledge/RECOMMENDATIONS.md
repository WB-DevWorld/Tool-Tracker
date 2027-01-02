# Recommendations

What we suggest next, in order of value. These are proposals. Work enters the plan only through the [queue](../handoff/QUEUE.md), and items marked **owner** need the owner's decision first.

## Before or at launch

| No. | Do | Because | Effort | Who decides |
| --- | --- | --- | --- | --- |
| R-01 | Done on 24 December: bring `/api/v2` collections back to the owner's rule of 17 December: only the owner removes items, with separate switches for "others can add" and comments. Name the tests after the rules | [KI-01](KNOWN_ISSUES_AND_TECHNICAL_DEBT.md) | Small | Settled by the 17 December rule |
| R-02 | Try email, then AccessLobby, against the real services on staging before switching them on in production | [KI-02](KNOWN_ISSUES_AND_TECHNICAL_DEBT.md), [L-020](LESSONS_LEARNED.md#l-020-a-stand-in-proves-your-code-not-the-connection) | Small once accounts exist | **owner** provides accounts |
| R-03 | Walk the live staging site by hand as a stranger, a new account and a second team member, on a phone and a computer | [L-021](LESSONS_LEARNED.md#l-021-walk-through-as-every-kind-of-person) | An hour or two | Team |

## In the first weeks after launch

| No. | Do | Because | Effort | Who decides |
| --- | --- | --- | --- | --- |
| R-04 | Extend the browser journey in CI, which since 24 December covers a first visit with accessibility checks, to a part payment, an approval and a record with repeating rows | [KI-09](KNOWN_ISSUES_AND_TECHNICAL_DEBT.md); would have caught PR 50's fault | Medium | Team |
| R-05 | Run one shared table of examples against the browser and server rules, then move the rules to a shared package | [KI-08](KNOWN_ISSUES_AND_TECHNICAL_DEBT.md) | Small, then medium | Team |
| R-06 | Decide what happens to data in the first app, then retire `apps/web`, `/api/v1` and the old release path together | [KI-17 to KI-19](KNOWN_ISSUES_AND_TECHNICAL_DEBT.md) | Medium | **owner** |
| R-07 | Test every `/api/v2` route with a second workspace, from one list, so that a new route without a test fails | [KI-07](KNOWN_ISSUES_AND_TECHNICAL_DEBT.md) | Medium | Team |
| R-08 | Make CI finish quickly for document-only changes, use a merge queue, delete merged branches | [KI-13 to KI-15](KNOWN_ISSUES_AND_TECHNICAL_DEBT.md) | Small | **owner** for branch rules |
| R-09 | Make the quality gate a required check, and ask for a second reader on access, money and stored-data changes | [KI-10](KNOWN_ISSUES_AND_TECHNICAL_DEBT.md) | Small | **owner** |
| R-10 | Let the staging deployer retry a failed commit a limited number of times | [KI-12](KNOWN_ISSUES_AND_TECHNICAL_DEBT.md) | Small | Team |
| R-11 | Done in part on 24 December: a public-safety check for documents. Extend it to pull request text | [KI-11](KNOWN_ISSUES_AND_TECHNICAL_DEBT.md) | Small | Team |
| R-16 | Prepared on 24 December: [an alarm](../../deploy/alarm/README.md) that watches production from another server. Start it with the first install | [KI-25 and KI-26](KNOWN_ISSUES_AND_TECHNICAL_DEBT.md) | Small | Team |
| R-17 | Generate the API contract from the code and compare it in CI | [KI-23](KNOWN_ISSUES_AND_TECHNICAL_DEBT.md) | Medium | Team |
| R-18 | Choose a licence or make the repository private | [KI-24](KNOWN_ISSUES_AND_TECHNICAL_DEBT.md) | Small | **owner** |
| R-19 | Agree a retention period and a privacy notice. What deleting an account does was agreed on 29 December | [assessment](../standards/STANDARDS_ASSESSMENT.md#data-protection) | Small to decide, medium to build | **owner** |
| R-20 | Keep a small record of what was ended (members, invitations, links, deletions) beside the backups, and apply it after a restore. DonLoft has a working example | [KI-28](KNOWN_ISSUES_AND_TECHNICAL_DEBT.md), [L-044](LESSONS_LEARNED.md#l-044-a-restore-brings-back-what-people-ended) | Medium | Team, after the launch |
| R-21 | Run the first-visit browser test in a second engine too (Firefox or WebKit) | [From DonLoft](LESSONS_FROM_OTHER_TEAMS.md#worth-doing-not-done) | Small | Team |
| R-22 | Set up and test a second way to reach the servers | [L-035](LESSONS_LEARNED.md#l-035-never-run-a-deployment-from-a-personal-computer) | Small | **owner** |
| R-23 | Done on 26 December: in both `deploy.sh` files, run the migration alone before replacing any container, stop there if it fails, and go back with `--no-deps`. Rehearse it with a migration that fails on purpose | [KI-29](KNOWN_ISSUES_AND_TECHNICAL_DEBT.md), [L-046](LESSONS_LEARNED.md#l-046-rehearse-the-release-whose-migration-fails) | Small | Team, before the first update of the live site |
| R-24 | Remember a started sign-in for longer than AccessLobby's email link works, for example 45 minutes | [KI-30](KNOWN_ISSUES_AND_TECHNICAL_DEBT.md) | Small | Team |
| R-25 | Let the staging deployer compare its installed script, timer and service with the release it has just fetched, and write a line in its log when they differ | [L-047](LESSONS_LEARNED.md#l-047-a-script-installed-by-hand-is-not-live-when-it-is-merged) | Small | Team |
| R-26 | Use the workspace's time zone for "today" in fill from text and as the first date in the payment form | [KI-31](KNOWN_ISSUES_AND_TECHNICAL_DEBT.md) | Small | Team |
| R-27 | Let the test commands stop at once when Node is not the version in `.node-version` | [L-093](LESSONS_LEARNED.md#l-093-test-with-the-version-you-ship) | Small | Team |
| R-28 | Restore a backup on a server that has never held the app, with its own roles and settings, before the live site has real users | [From the CETECH shop](LESSONS_FROM_OTHER_TEAMS.md#worth-doing-not-done) | Small | Team |
| R-29 | Done, in `staging` since 31 December: let the page server keep idle connections longer than the proxy in front of it, for example `server.keepAliveTimeout` of 120 seconds in `serve.mjs`, with a test | [KI-33](KNOWN_ISSUES_AND_TECHNICAL_DEBT.md) | Small | Team |
| R-30 | Done, in `staging` since 31 December: let the page server end by itself at the stop signal: take no new connections, shorten the idle time, finish the running answers, with a test that sends the signal while an answer is under way | [KI-34](KNOWN_ISSUES_AND_TECHNICAL_DEBT.md) | Small | Team |
| R-31 | Done, on staging since 1 January: let the API end after its clean-up: `app.enableShutdownHooks(undefined, { useProcessExit: true })` in `main.ts`. In our trial it then stopped in 0.1 to 0.2 seconds, with the same number of running answers delivered | [KI-35](KNOWN_ISSUES_AND_TECHNICAL_DEBT.md) | Small | Team |
| R-32 | Ask about unsaved changes in the app's own dialog, with the focus on staying, and try it with Enter held down | [KI-36](KNOWN_ISSUES_AND_TECHNICAL_DEBT.md) | Small | Team |
| R-33 | Built on 1 January for staging and the live kit, not on a server yet: start our databases with `log_error_verbosity=terse`. Their log then names the error, the table and the command, but no longer the refused value. The program that asked still gets the full message, so the deploy log stays as useful | [L-057](LESSONS_LEARNED.md#l-057-error-messages-carry-peoples-data), [trial](LESSONS_FROM_OTHER_TEAMS.md#taken-over) | Small, with a restart of the database | Team |
| R-34 | Built on 2 January, works once it is on `main`: let Dependabot watch the images of all three apps and propose them in one pull request. It leaves out a new Node major, so that repaired images of the present one are proposed | [KI-37](KNOWN_ISSUES_AND_TECHNICAL_DEBT.md) | Small. Proposals only, no automatic merging (D-33) | Team |

## When use grows

| No. | Do | Start when |
| --- | --- | --- |
| R-12 | Load items as needed instead of all at the start | A workspace nears 1,000 items, or opening takes over two seconds |
| R-13 | Consider database row rules as a second line of defence | Before outside organisations hold sensitive data here |
| R-14 | Move counters and limits to the database | Before running a second copy of the API |
| R-15 | Split the largest files | One by one, when a feature next changes them |

The thresholds in R-12 are our starting guess, not a measurement.

## What we advise against

- **More features before a real trial.** The next most valuable information comes from a person using it.
- **Splitting the API into services.** Nothing here needs it, and payments rely on single transactions.
- **Rewriting large files as a project of its own.** High risk, nothing the user can see.
- **Merging TypeScript 7 or Node 26 updates to clear the list.** They fail CI today; take them one at a time.
