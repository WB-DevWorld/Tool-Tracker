# Project history

12 November to 26 December 2026. Pull request numbers link to this repository unless they say otherwise. [How to read the claims](README.md#how-to-read-the-claims).

## In one page

| Period | What happened | Result |
| --- | --- | --- |
| 12 to 23 November | A two-person team built ToolTrack: accounts, a software catalogue, collections, and a careful release pipeline | Releases v0.1.0 to v0.1.4, in another account |
| 15 to 17 December | The code moved to this repository. A daily routine made small changes | PRs 11 to 16 |
| 17 December | The owner chose the separately made v0.3 frontend as the product. It joined the repository and its backend was started the same day | PRs 17 to 38 |
| 18 to 20 December | Almost no progress: waiting for a server, then a deployment that stopped halfway | No merges |
| 21 to 22 December | Staging went live with automatic deployment. A quality gate was adopted. Every v0.3 screen moved to the server | PRs 41 to 58 |
| 23 December | An optional AI feature, a launch review that found serious faults, a production package, and AccessLobby sign-in | PRs 59 to 63; 64 and 65 open |

**State at the end of 23 December:** the app works for real accounts, except file attachments. It is on staging. It is **not** in production, which waits for a web address and backup storage. Email reminders, AI and AccessLobby sign-in are built but switched off, and none of the three has run against its real outside service.

Between the start of the owner-directed work on 17 December and 23 December, 45 pull requests were merged, changing 294 files and adding about 66,000 lines. About 45,000 of those are the tracker, much of it imported as it was; about 17,000 are the API and its tests.

## 1. The original application (November)

- **Task and reason:** a personal catalogue of software tools: what is used, by which department, with what kind of access.
- **Built:** Next.js web app (`apps/web`), NestJS API (`apps/api`), PostgreSQL through Prisma, Better Auth sign-in, categories, department tags, private and public collections.
- **Also built:** a strict release path with signed manifests, immutable images, migration checks, and guarded Dokploy deployment ([CI/CD architecture](../CI-CD-ARCHITECTURE.md)).
- **Difficulties:** the first production deployment needed four small releases (v0.1.1 to v0.1.4) to teach the safety checks what a real server reports ([changelog](../../CHANGELOG.md)).
- **Outcome:** released. Known gaps were written down honestly, including one about sign-in limits behind a proxy that came back as a launch fault a month later ([L-022](LESSONS_LEARNED.md#l-022-a-written-limitation-is-not-a-fixed-one)).
- **Left open:** no dashboard, costs or renewals. "Subscription" was only a label.

## 2. Move to this repository and the daily routine (15 to 17 December)

- **PRs [11](https://github.com/WB-DevWorld/Tool-Tracker/pull/11), [12](https://github.com/WB-DevWorld/Tool-Tracker/pull/12):** CI and releases adapted to this repository, containers aligned to Node 24, and a source package anyone can run locally.
- **PRs [13](https://github.com/WB-DevWorld/Tool-Tracker/pull/13), [14](https://github.com/WB-DevWorld/Tool-Tracker/pull/14):** the tool editor explains missing categories and keeps what was typed.
- **PRs [15](https://github.com/WB-DevWorld/Tool-Tracker/pull/15), [16](https://github.com/WB-DevWorld/Tool-Tracker/pull/16):** a notice that search covers only the newest 100 tools. This explained the fault; PR 20 later addressed it in the API.
- **What could be better:** the routine merged its own work with no second reviewer, and nobody could later say what had been running it.

## 3. Review and change of direction (17 December)

- **Task:** understand the project folder and repository before touching anything.
- **Approach:** read-only. Every file of the local copy was compared with the repository by content.
- **Found:** the local copy was an old release, 14 commits behind. A new frontend, v0.3, covered subscriptions, expenses, records and approvals, but ran only in the browser on sample data. The two shared no code and no data model.
- **Also found:** any signed-in user could change or delete another person's public collection; the tool list stopped at 100.
- **Decision:** v0.3 is the product frontend, replacing `apps/web` feature by feature ([decision log](../handoff/DECISIONS_LOG.md)).
- **Outcome:** [PR 17](https://github.com/WB-DevWorld/Tool-Tracker/pull/17) recorded the direction and paused the old routine with a [marker file](../handoff/PAUSED).

## 4. First repairs and the import of v0.3 (17 December)

| PR | What and why | Notes |
| --- | --- | --- |
| [18](https://github.com/WB-DevWorld/Tool-Tracker/pull/18) | Only the owner edits or deletes a collection | Delete had reused the rule for viewing |
| [19](https://github.com/WB-DevWorld/Tool-Tracker/pull/19) | v0.3 added as `apps/tracker`, unchanged except for tooling, with its 131 tests in CI | Kept on its own Next.js version |
| [20](https://github.com/WB-DevWorld/Tool-Tracker/pull/20) | Paged search over every tool | A test failed first on the sign-up limit. `GET /tools` itself still returns 100, so old clients keep working |
| [21](https://github.com/WB-DevWorld/Tool-Tracker/pull/21) | A small `Store` interface between the screens and storage | Made everything in sections 5 to 7 possible without rewriting screens |
| [23](https://github.com/WB-DevWorld/Tool-Tracker/pull/23) | Owner switches: let others add, allow comments | In the first API (`/api/v1`) and `apps/web` only |

## 5. The new backend, first half (17 December)

- **Task:** give v0.3 a real server. New routes under `/api/v2`, following the draft contract in [openapi.json](../../apps/tracker/docs/openapi.json).
- **Approach:** one additive slice per pull request, each with its own migration, tests and way back.
- **Built:** workspaces, roles and tools ([22](https://github.com/WB-DevWorld/Tool-Tracker/pull/22)); subscriptions ([24](https://github.com/WB-DevWorld/Tool-Tracker/pull/24)); payments, reversals and renewals ([25](https://github.com/WB-DevWorld/Tool-Tracker/pull/25)); overview ([27](https://github.com/WB-DevWorld/Tool-Tracker/pull/27)); activity, favourites and archive ([28](https://github.com/WB-DevWorld/Tool-Tracker/pull/28)); shared workspaces and invitations ([29](https://github.com/WB-DevWorld/Tool-Tracker/pull/29)). Promoted to `main` in PRs 26 and 30.
- **Affected:** `apps/api/src/workspaces`, `apps/api/prisma/migrations`.
- **What could be better:** the contract had been drafted for an earlier version of the frontend. It had no expenses, several departments per tool, or uncertain amounts, so later pull requests widened tables made hours before.

## 6. Real accounts and the first server-backed screens (17 December)

- **Trigger:** the owner asked that every page be ready for real people.
- **Choice put to the owner:** (A) connect each feature to proper tables, slower but safe for teams, or (B) save each workspace as one copy, quick but useless for teams. The owner chose A.
- **Built:** a server for the static frontend that forwards sign-in and API calls ([31](https://github.com/WB-DevWorld/Tool-Tracker/pull/31)); real accounts ([32](https://github.com/WB-DevWorld/Tool-Tracker/pull/32)); switches that hide anything not yet saved on the server ([33](https://github.com/WB-DevWorld/Tool-Tracker/pull/33)); tools ([34](https://github.com/WB-DevWorld/Tool-Tracker/pull/34) to [36](https://github.com/WB-DevWorld/Tool-Tracker/pull/36)); subscriptions and payments ([37](https://github.com/WB-DevWorld/Tool-Tracker/pull/37), [38](https://github.com/WB-DevWorld/Tool-Tracker/pull/38)).
- **Difficulty:** a database rule rejected waived payments and had to be corrected before PR 37 passed.
- **Estimate versus reality:** option A was described as "several weeks". The screens were all connected by 22 December, five days later. File attachments and the real outside services were not.

## 7. Staging (19 to 21 December)

- **Task:** put the staging branch on a real server.
- **Difficulties, in order:**
  1. Access seemed refused. The key was held, unlocked, by the computer's key agent, which our commands did not use.
  2. The first image build ran under a session on a personal computer. The computer went offline, the build stopped, and nothing resumed it for two days.
  3. The tracker's calls reached a different application, because another service on the shared network also answered to the name `api`. Ours now has a unique name.
  4. A signed-out visitor saw "Workspace unavailable", then a blank page ([44](https://github.com/WB-DevWorld/Tool-Tracker/pull/44)).
  5. The first download was about 950 KB, sent uncompressed. Compression brought it to about 277 KB ([45](https://github.com/WB-DevWorld/Tool-Tracker/pull/45)).
- **Then automated:** a timer on the server deploys each staging commit once its CI has passed, checks its health and goes back if it fails ([46](https://github.com/WB-DevWorld/Tool-Tracker/pull/46), [how it works](../../deploy/staging-server/README.md)). The first run failed on a file path and was fixed.
- **Outcome:** sign-up, a subscription and a part payment were checked on the live site on 21 December.
- **Left over:** PRs 45 and 46 were green by 22:52 on 21 December and set to merge themselves, but did not. They went in with PR 60 on 23 December ([L-030](LESSONS_LEARNED.md#l-030-auto-merge-waits-for-ever-when-branches-must-be-up-to-date)).

## 8. Quality standard (21 December)

- **Task:** apply the owner's wider product standard here, publishing only a short public-safe version.
- **Built in [PR 41](https://github.com/WB-DevWorld/Tool-Tracker/pull/41):** a [design reference, experience audit and ten-question gate](../quality/README.md), a workflow that checks the ten answers, a plan for AccessLobby sign-in, and the top audit fix: a removed team member's open work is handed on.
- **Difficulty:** the image scan had begun failing for every pull request because of a new advisory in the base image. Fixed in the same pull request.
- **What could be better:** the gate's check reports a failure but is not one of the checks the branch rules require ([KI-10](KNOWN_ISSUES_AND_TECHNICAL_DEBT.md)).

## 9. The new backend, second half (21 to 22 December)

| PR | What was added |
| --- | --- |
| [42](https://github.com/WB-DevWorld/Tool-Tracker/pull/42) | Versioned templates, records, revisions, handover of open work on the server |
| [43](https://github.com/WB-DevWorld/Tool-Tracker/pull/43) | All 16 field types, conditions and calculations, worked out by the server |
| [47](https://github.com/WB-DevWorld/Tool-Tracker/pull/47) | Favourites, Trash and archive; a repair for a new `mysql2` advisory that blocked every pull request |
| [48](https://github.com/WB-DevWorld/Tool-Tracker/pull/48) | Follow-ups, completed rounds, related items, fixed template names |
| [49](https://github.com/WB-DevWorld/Tool-Tracker/pull/49) | Records and Templates screens save to the server |
| [50](https://github.com/WB-DevWorld/Tool-Tracker/pull/50) | Approvals; and a fix: records with repeating rows could not be saved |
| [51](https://github.com/WB-DevWorld/Tool-Tracker/pull/51) | Expense payments and the Expenses screen |
| [52](https://github.com/WB-DevWorld/Tool-Tracker/pull/52), [53](https://github.com/WB-DevWorld/Tool-Tracker/pull/53) | Branches, assignees and the team workspace |
| [54](https://github.com/WB-DevWorld/Tool-Tracker/pull/54) | Backup and restore that respects history which cannot be undone |
| [55](https://github.com/WB-DevWorld/Tool-Tracker/pull/55), [56](https://github.com/WB-DevWorld/Tool-Tracker/pull/56) | Collections and read-only share links |
| [57](https://github.com/WB-DevWorld/Tool-Tracker/pull/57), [58](https://github.com/WB-DevWorld/Tool-Tracker/pull/58) | Queue brought up to date; email reminders, off until an email account exists |

- **Approach that worked:** read what the screen saves, add exactly that to the server, connect the screen, then walk the journey in a browser against the real API and a real database.
- **Difficulty:** the staging site cannot be opened from the workspace that wrote the code, so the walk-throughs ran on a local copy.
- **Left open:** the owner's collection rules from section 4 were not fully carried into the new collections until 24 December ([KI-01](KNOWN_ISSUES_AND_TECHNICAL_DEBT.md)).

## 10. An optional AI feature (23 December)

- **Task:** study how a sister product uses AI and bring over what fits.
- **Kept:** the safety rules, not the features. **Built in [PR 59](https://github.com/WB-DevWorld/Tool-Tracker/pull/59):** paste a receipt and the add form fills in. Each detail must quote the words it came from, and the API drops any detail whose words are not in the text.
- **State:** hidden until a key is supplied. Tested with a stand-in, so its accuracy on real receipts is unknown.

## 11. Launch review (23 December)

- **Task:** say honestly whether the app is ready for 26 December and fix what does not need the owner.
- **Found and fixed in [PR 60](https://github.com/WB-DevWorld/Tool-Tracker/pull/60) and [PR 61](https://github.com/WB-DevWorld/Tool-Tracker/pull/61):**
  - Behind the proxy, all visitors shared one sign-in limit, so one person's failed attempts blocked everyone.
  - Real accounts saw demonstration wording ("use fictional data").
  - Signed-in people saw a sample person's name and photo as their own.
- **Also built:** a [production package](../../deploy/production-server/README.md), rehearsed on a throwaway machine including a backup, a restore and a deliberately broken release. It has not been used on the real server.
- **Outcome:** `main` was brought level with `staging` for the first time in six days ([62](https://github.com/WB-DevWorld/Tool-Tracker/pull/62)). Status is kept in [launch status](../handoff/LAUNCH-STATUS.md).
- **Stopped:** a password reset by email was begun and dropped, unmerged, when the owner chose AccessLobby.

## 12. AccessLobby sign-in (23 December)

- **Task:** use the shared sign-in service, which also solves forgotten passwords.
- **Built in [PR 63](https://github.com/WB-DevWorld/Tool-Tracker/pull/63):** sign-in beside the existing one, connecting an existing account only with proof of both, sessions re-checked with the service, and sign-out everywhere. 14 end-to-end tests run against a stand-in.
- **Discovered:** the service must verify a DNS record on the app's exact host. Our temporary staging host name cannot carry one, so registration waits for a real domain name.
- **State:** off. Never tried with the real service. [Plan and registration values](../identity/ACCESSLOBBY-SIGN-IN-PLAN.md).

## 13. File attachments (started 23 December)

DonLoft, the file service, added a way for other apps to store files that evening. Work on attachments began in its own thread, will stay off by default, and is agreed to stay out of staging until the launch install is done. It is [PR 65](https://github.com/WB-DevWorld/Tool-Tracker/pull/65), merged on 24 December and still switched off.

## 14. The first real visitor's path (24 December)

- **Task:** walk the app as a stranger, a new account and each role, before the launch.
- **Found and fixed:** ten faults ([PR 71](https://github.com/WB-DevWorld/Tool-Tracker/pull/71)), among them a first tool that could not be saved without a category. Then two more on staging in the first seconds after sign-up ([PR 74](https://github.com/WB-DevWorld/Tool-Tracker/pull/74)). A browser test now repeats the visit in CI.
- **Also that day:** the owner's rules for collections came back ([PR 69](https://github.com/WB-DevWorld/Tool-Tracker/pull/69)), and nine dependency updates went in together ([PR 70](https://github.com/WB-DevWorld/Tool-Tracker/pull/70)).

## 15. Shared sign-in meets the real service (24 December)

- Staging moved to a registered address, and AccessLobby sign-in was switched on there the same afternoon. The real service showed what the stand-in had not ([PR 79](https://github.com/WB-DevWorld/Tool-Tracker/pull/79), [PR 84](https://github.com/WB-DevWorld/Tool-Tracker/pull/84), [PR 86](https://github.com/WB-DevWorld/Tool-Tracker/pull/86)).
- **Decided by the owner:** the live site signs people in only through AccessLobby, and appears in its app list. Texts about signing out were corrected for that ([PR 92](https://github.com/WB-DevWorld/Tool-Tracker/pull/92)).
- **State:** tested on staging with two people. The live site is registered but not installed.

## 16. An outage we caused, and nine teams' rules (24 December)

- At 20:01 UTC a command of ours crashed Docker on the shared staging server. All 71 containers were running again by 20:37 ([L-040](LESSONS_LEARNED.md#l-040-in-full-a-command-that-only-looks-stopped-everyone)).
- The teams were already discussing the nearly full disk. They ended with [16 agreed lines](../operations/SHARED-SERVERS.md). Our part: a [report that removes nothing](../../deploy/storage-report/README.md) ([PR 81](https://github.com/WB-DevWorld/Tool-Tracker/pull/81)), a smaller image ([PR 77](https://github.com/WB-DevWorld/Tool-Tracker/pull/77)), and a deployment script that leaves other teams' cache alone (merged that day, installed there on 27 December, [L-047](LESSONS_LEARNED.md#l-047-a-script-installed-by-hand-is-not-live-when-it-is-merged)).

## 17. Working with the other teams (24 and 25 December)

- Tool Tracker took part in agreeing shared product data and in an architecture debate. Neither changes this app. The architecture records are proposals until the owner approves them.
- On 25 December the owner asked every team to share lessons continuously. The teams' shared page is [POII issue 446](https://github.com/WB-DevWorld/POII/issues/446); what we use from it is in [lessons from other teams](LESSONS_FROM_OTHER_TEAMS.md).

## 18. Audit and last fixes (25 December)

- The owner asked for a complete audit with proof for each finding. Three faults in team work were fixed before the install ([PR 94](https://github.com/WB-DevWorld/Tool-Tracker/pull/94)): members with the same name, records in Trash of people who left, and the rules for confirming a renewal. Further work from the audit waits for the owner's approval.
- **State on 25 December:** `main` is ready to install. The live site waits for backup storage off the server.

## 19. The planned launch day (26 December)

- **On staging and `main`** ([PR 107](https://github.com/WB-DevWorld/Tool-Tracker/pull/107), [PR 108](https://github.com/WB-DevWorld/Tool-Tracker/pull/108)): an [address that says whether tracker, API and database work](https://github.com/WB-DevWorld/Tool-Tracker/pull/106), notices when a record is returned or approved, and lists that keep their place. The lessons of the days before went in with the same build.
- **State at 20:00 UTC:** the live site is not installed. It waits for two answers from the owner: which production server, and where backups go. The shops' opening, which shares that server, also moved, so nobody has to rush.

## 20. Safer updates and a wait (27 December)

- **On staging since 02:18 UTC** ([PR 110](https://github.com/WB-DevWorld/Tool-Tracker/pull/110), with [PR 111](https://github.com/WB-DevWorld/Tool-Tracker/pull/111)): a release's database migration runs before anything is replaced, and each visitor has a request limit. The current deploy script was installed on the staging server just before.
- **A fault found by a test that failed once** ([PR 113](https://github.com/WB-DevWorld/Tool-Tracker/pull/113)): a list could lose its filter on a slow device. Repaired, on staging, and with everything else on `main` since 04:00 UTC ([PR 112](https://github.com/WB-DevWorld/Tool-Tracker/pull/112)).
- **State at 20:30 UTC:** the live site is still not installed, and has no new date. It waits for the same two answers from the owner as the day before.

## 21. The first phase of improvements, and January (28 December)

- **New date:** the owner set January 2027 as the deadline for the launch.
- **On staging since about 16:02 UTC** ([PR 115](https://github.com/WB-DevWorld/Tool-Tracker/pull/115), nine joined pull requests): reminders before the last day to cancel ([PR 117](https://github.com/WB-DevWorld/Tool-Tracker/pull/117)), an error number for each failure ([PR 118](https://github.com/WB-DevWorld/Tool-Tracker/pull/118)), a workspace that opens with 5 requests instead of 527 and a switch between teams ([PR 119](https://github.com/WB-DevWorld/Tool-Tracker/pull/119)), one question for a first item ([PR 120](https://github.com/WB-DevWorld/Tool-Tracker/pull/120)), safeguards for payments, permissions and pages ([PR 121](https://github.com/WB-DevWorld/Tool-Tracker/pull/121)), smaller releases ([PR 122](https://github.com/WB-DevWorld/Tool-Tracker/pull/122)), and asking for an account to be deleted ([PR 123](https://github.com/WB-DevWorld/Tool-Tracker/pull/123)). Several were tried there the same afternoon with invented accounts.
- **Built but switched off:** public pages, until their wording is approved ([PR 116](https://github.com/WB-DevWorld/Tool-Tracker/pull/116)); removing accounts, until the owner confirms the rule; images built by GitHub, until the owner turns them on.
- **Found by testing, waiting for the next build** ([PR 124](https://github.com/WB-DevWorld/Tool-Tracker/pull/124)): the page server could stop when a visitor left just before an answer, and the app sometimes asked about unsaved changes after saving.
- **State at 20:30 UTC:** the live site is not installed. It waits for the owner's choice of server, which also decides how often backups are made.

## 22. Ready to install (29 December)

- **On staging since about 05:35 UTC and on `main` since 05:41** ([PR 124](https://github.com/WB-DevWorld/Tool-Tracker/pull/124), [PR 125](https://github.com/WB-DevWorld/Tool-Tracker/pull/125)): the repairs of the day before, an error number for crashes of the page, and two backup schedules for the live site, one for a server of its own (every hour) and one for a shared server (every day).
- **Owner's decisions:** an account is removed 30 days after its owner asks, and shared teams keep the work without the name ([PR 129](https://github.com/WB-DevWorld/Tool-Tracker/pull/129)). The wording of the public pages is approved ([PR 130](https://github.com/WB-DevWorld/Tool-Tracker/pull/130)). Both wait for the next staging build.
- **Staging server, 19:34 UTC:** the current deploy script and the storage report are installed. The report's first run removed nothing. The script has not carried out a release yet.
- **State at 20:30 UTC:** the live site is not installed. It waits for the owner's choice of server.

## 23. The last build of the year (31 December)

- **On staging since about 16:24 UTC** ([PR 133](https://github.com/WB-DevWorld/Tool-Tracker/pull/133)) and on `main` since 16:38 ([PR 138](https://github.com/WB-DevWorld/Tool-Tracker/pull/138)): removing accounts after 30 days, the approved public pages, what we learned from a staff test at another team ([PR 132](https://github.com/WB-DevWorld/Tool-Tracker/pull/132)), and a page server that keeps idle connections longer and ends at the stop signal. The turn on the shared server came a day earlier than planned.
- **First release by the new deploy script:** it ran without help. Seen from outside every 20 seconds, the start page was away for less than a minute.
- **Speed targets:** the owner passed on targets for pages and for answers after a press. Tool Tracker was measured against them, on a local copy, and with 100 people at once for the first time ([PR 134](https://github.com/WB-DevWorld/Tool-Tracker/pull/134)).
- **State at 20:30 UTC:** the next joined build, [PR 139](https://github.com/WB-DevWorld/Tool-Tracker/pull/139), waits for its turn on 1 January. The live site is not installed.

## 24. Into the new year (1 January 2027)

- **On staging since 04:05 UTC** ([PR 139](https://github.com/WB-DevWorld/Tool-Tracker/pull/139)) and on `main` since 04:17 ([PR 140](https://github.com/WB-DevWorld/Tool-Tracker/pull/140)): faster first page and long lists, session checks counted for each person, an API that stops at once, a Files heading that says storage is not connected yet, and the way into all documents, `CLAUDE.md`. The shared server was free in the night, so it did not wait for its turn at 10:15. Seen from outside every 5 seconds, the site was away for at least 15 seconds.
- **The turn of the year** broke nothing: GitHub's checks passed with the date in 2027.
- **Places and addresses:** the shop teams and the ERPNext team agreed in one evening on rules for one shared place ID, and the owner said yes to it. Tool Tracker answered that it keeps no such addresses and needs none ([our answer](https://github.com/WB-DevWorld/POII/issues/446#issuecomment-8265978008)).
- **Automatic updates:** the owner asked for one way for all projects. A proposal exists and nothing has changed here.
- **State at 20:30 UTC:** the live site is not installed. It waits for the owner's choice of server.
