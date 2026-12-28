# Tool Tracker launch status

**Target:** January 2027 (owner, 28 December); no exact day yet · **Last updated:** 2026-12-28 10:42 UTC

> The live copy is on the [status branch](https://github.com/WB-DevWorld/Tool-Tracker/blob/claude/project-thread-7tqevz/docs/handoff/LAUNCH-STATUS.md). A scheduled check refreshes it once an hour until the live site is installed, which is the most often the scheduler allows. It is merged into `staging` and `main` with each release of work, so the copy on those branches can be older.

## Readiness

**Not live.** The owner set January 2027 as the firm deadline on 28 December. The first date, 26 December, passed without the live install, which waits for two answers from the owner: which production server, and which backup storage. The app works for real accounts and its tests pass. The owner chose on 23 December to launch on the production server. Its address, `tooltrack.cetechbpa.com`, exists since 24 December. Off-server backups are still needed first. On the same day the owner decided that Tool Tracker should use AccessLobby for sign-in. That works on staging with the real AccessLobby since 13:04 UTC on 24 December, beside our own sign-in. Renewing a 15-minute sign-in, which production needs, passed there at 18:39.

| Area | State |
| --- | --- |
| App features for real accounts | Done, except file attachments |
| Staging | Built automatically from `staging` after CI passes. Checked on the public site between 05:38 and 05:44 on 24 December: a new version is running, with the collections change (PR 69) in it. Its welcome and sign-up pages pass a browser check at phone and desktop size. Signed in at 10:18: tools, an expense, a team, an invitation, a collection and its settings all save and are still there after a reload, and at 16:16 so do a first save and a team join right after sign-up, and a second member adding to a collection and commenting. All test accounts are deleted. Logs show no errors |
| Production | Chosen for launch, not deployed. The address is ready. Waits on the owner's choice of server and backup storage. Read the shared server's issue before starting |

## What this team owns

The Tool Tracker app (`apps/tracker`), its API and database (`apps/api`), its CI and its staging deployment. Sign-in through AccessLobby and file storage in DonLoft belong to those teams.

## Completed

- Accounts, personal and team workspaces, roles, branches, invitation links and handover of open work
- Tools, subscriptions, payments, renewals, expenses and CSV import
- Records, templates, approvals, calendar, insights and in-app reminders
- Collections, read-only share links, backup and restore
- Email reminders (PR 58) and Fill from text (PR 59): built, and off until their keys exist
- Launch fixes (PR 60, which includes PRs 45 and 46): each visitor gets their own sign-in limit, no demo wording for real accounts, a faster first load, and staging deployment files with the email settings
- Signed-in people see their own name, not a sample profile (PR 61)
- A production package, `deploy/production-server` (PR 61): rehearsed on a throwaway machine and not deployed
- Two faults right after sign-up, found on staging (PR 74): a first save was refused while the workspace was still loading, and someone who joined a team at once was shown their personal workspace. Fixed, and checked on staging at 16:16 on 24 December
- One index to all project knowledge, with a check that keeps the documents in step with the code (PR 73)
- Nine dependency updates (PR 70): merged to `staging`
- `main` includes everything on `staging` up to 127f07d, so production can be installed from it
- Fixes from a first visit (PR 71), such as a tool that couldn't be saved without a category: merged to `staging`
- Collections follow the owner's rule (PR 69): only the owner edits or removes, with switches for adding and comments. Merged to `staging`. It adds one table and two settings that start off
- File attachments through DonLoft (PR 65): merged to `staging` at 02:28 on 24 December, off by default. Tested against stand-ins only, and not part of the 26 December launch
- Sign-in with AccessLobby beside our own (PR 63): on at staging, where the owner signed in, saved a tool, reloaded and signed out of all connected apps on 24 December. Not registered for production yet

## In progress

- PR 115, the next staging build, joins nine pull requests in one: the repairs and library updates of 28 December, the lessons of 27 December (PR 114), public pages that stay off until their wording is approved (PR 116), last day to cancel and trial dates (PR 117), an error log (PR 118), faster opening and a team switcher (PR 119), an easier first item (PR 120), log limits and smaller releases on staging (PR 122), asking for an account to be deleted (PR 123), and stricter payments, permissions, text and pages (PR 121). It is merged when its checks pass and the shared server's teams give us our turn
- Removing accounts for good is built and switched off, until the owner confirms the rule

## Outstanding

- Install the live site, then check sign-in and sign-out with AccessLobby there
- Start the phone alarm that watches the live site, once production is installed (`deploy/alarm`)
- Our own password reset is not going ahead, because AccessLobby handles recovery
- A person's keyboard and screen reader check (EA-008)
- Dependency updates: TypeScript 7 and Node 26 wait because their checks fail. `@nestjs/testing` waits to move together with the rest of NestJS

## Blocked, waiting on the owner

- Off-server backup storage
- Email sending account (`SMTP_*` and `MAIL_FROM`)
- Whether people need terms of use and a full privacy notice at sign-up. Today there is only a short privacy and storage note
- AccessLobby approved our production registration at 19:10 on 24 December. The owner activates it once the live site answers
- Registering Tool Tracker as a service in AccessLobby and connecting it in DonLoft, once our attachments are built
- AI key and privacy approval for Fill from text

## Dependencies on other teams

| Team | What we need | What we saw on 23 December | Effect on launch |
| --- | --- | --- | --- |
| AccessLobby | A registered Tool Tracker client on staging, then one on production | Its onboarding guide starts with a signed-in person requesting the app. Its production still runs the 14 December release, and it asks for no staging installs during the teams' joint test on 24 December | **Launch dependency** since the owner's decision on 23 December |
| DonLoft | A way for another app to store and read files | Built on 23 December, on its `main`: an app signs in through AccessLobby and gets its own storage. It works on staging first and no app has connected yet | Our attachments can now be built, but can't be live in production on 26 December, because DonLoft has no production yet |
| Commerce repositories | A turn on the shared production server | No shared code or data. ERPNext finished its production update at 10:44 on 24 December and plans no other before the launch. Matlao's release there finished at 13:23. AccessLobby's sign-in step for Matlao finished at 16:04. The hosting maintenance finished at 18:49. No other team has work left there before our install | Our install is most likely on 25 December, and must finish before ERPNext's next production update on the morning of 27 December. We write on #117 when we start and finish, restart nothing shared and clean nothing up there |

**Requests we posted on 24 December:** [AccessLobby #344](https://github.com/WB-DevWorld/AccessLobby/issues/344) (our two registrations, and word when the maintenance ends) and [CETECH-ERPNext #117](https://github.com/WB-DevWorld/CETECH-ERPNext/issues/117) (hours to stay off the shared production server).

**What other teams need from us:** nothing open. Read on 24 December at 10:10: the status files of AccessLobby, ERPNext, Medusa, Matlao, DonLoft and the delivery engine. ERPNext asks us to install on the shared server only after its comment on #117. DonLoft waits for us to register for file storage, which needs the owner.

## Risks

- Sign-in with AccessLobby has not met the real service yet. It needs a staging client, tests on staging and a production client before launch.
- Until it is in place, someone who forgets a password is locked out.
- No production backup exists until its storage is chosen.
- The production server is shared with other apps, so free memory must be checked on the day.
- The shared staging server's disk was 93% full at 12:32 on 24 December. Other teams' clean-up brought it to 18 GB free at 13:06, and by 14:36 it was down to 9.6 GB, as ERPNext measured. All teams now discuss one plan in [AccessLobby #367](https://github.com/WB-DevWorld/AccessLobby/issues/367), and merges that build on staging wait, except launch fixes. When the hold ends, builds go one at a time and only with more than 10 GB free. Our own image is smaller since PR 77, and the disk is read every hour.

## Log

| Time (UTC) | Update |
| --- | --- |
| 2026-12-28 10:42 | PRs 122 and 123 joined PR 115. Together 125 API, 221 tracker, 89 deployment, 69 database and 19 browser tests pass on our own machine. GitHub has not started its checks: many jobs are waiting there. Staging answers and still runs the version of 27 December. No answer yet on the server and the backup storage |
| 2026-12-28 10:14 | PR 115 now joins PRs 114 and 116 to 121 in one build. Tested together on our own machine: 122 API, 218 tracker, 75 deployment, 65 database and 17 browser tests pass; 2 browser tests for the public pages are skipped until their wording is approved. The three database changes ran over data written by the version now on staging, every payment and total stayed, and that version still passes its 53 database tests on the changed database. Nothing of this is on staging yet |
| 2026-12-28 09:41 | The owner set January 2027 as the firm deadline for the launch. The server and the backup storage are still to be chosen. PR 115 now also holds the lessons of 27 December and three library updates. On our own machine all 109 API, 201 tracker, 75 deployment, 53 database and 12 browser tests pass with them. It is not on staging yet |
| 2026-12-28 05:10 | A browser test failed once at 04:40 on PR 115 and led to a real fault: on a slow device, Back right after a refresh sometimes did nothing until it was pressed again (6 of 192 tries). Repaired in PR 115 with a test that fails without the repair. All 12 browser tests and 201 tracker unit tests pass locally. The fault is on `staging` and `main` until PR 115 is merged |
| 2026-12-28 02:37 | A test of the reminder emails failed once at 01:39 on PR 115. Cause found and repaired in the test: it switched a reminder off after an email could already have gone out. The app is unchanged. All checks of PR 115 passed again at 01:52 |
| 2026-12-27 20:37 | PR 115 tightens the production kit before its first use: the backup log is readable for root only and doesn't repeat a refused row. PR 114 holds the lessons of 27 December. Both wait, because all teams agreed to start no build on the shared staging server until Monday 28 December, 12:00 UTC, moved at 23:54 to 16:00 UTC. ERPNext read 18 GB free at 18:56 |
| 2026-12-27 17:38 | The CETECH storefront team wrote at 17:28 that its new shop opens in January 2028, by its owner's decision; nothing was said about the other shops or ERPNext's update. That sets no date for Tool Tracker: the live install still waits only for the owner's two answers. Staging answers; 12 GB free there by ERPNext's reading of 16:19, so we start no build before there is more room |
| 2026-12-27 04:00 | PR 113, the repair for lists on slow devices, is live on staging since 03:50 (`3d21567`): containers healthy, no errors since the start, 15 GB free (80% used). PR 112 brought it and everything of PR 110 to `main` (`f73d803`), all checks passed. That is now the version for the live install, which still waits for the owner's two answers |
| 2026-12-27 02:48 | A browser test failed once in PR 112. The cause is a real, small fault, on staging and `main` since 26 December: on a slow device, going back within a moment of opening another page could clear the list's filter. Nothing saved was affected. Repaired, with a test that fails without the repair. It goes to staging in the next free turn, then to `main` with PR 112 |
| 2026-12-27 02:24 | PRs 109 to 111 are live on staging since 02:18 through PR 110 (`d063706`): safer updates, a limit on requests per visitor, processor caps for the live containers, and lessons. Containers healthy, no errors since the start, 16 GB free (79% used). The server's deploy script was still the one of 24 December, 02:18, and is now the current one; this was its first release, and it worked. It goes to `main` next, for the live install. Not checked on staging: reaching the limit |
| 2026-12-27 00:38 | 26 December ended without the live install, because the choice of production server and backup storage is still open. The hourly check goes on until the live site is installed. PR 110 (safer updates, request limits, lessons) has passed all checks and waits for its turn on the staging server, which another team read at 23 GB free at 00:23 |
| 2026-12-26 21:31 | PR 111 (a limit on requests per visitor, processor caps for the live containers) joins PR 110 for one staging build on 27 December. Rehearsed on a throwaway copy with the caps on: a first install was healthy in 27 seconds, and of 700 requests from one signed-out visitor 600 were answered and 100 were asked to wait, while the page and sign-in kept working |
| 2026-12-26 20:38 | The daily lessons review found that an update whose database migration fails would have left the site with no version running (KI-29). It can't affect the first live install. Both deploy scripts are repaired and rehearsed on a throwaway copy with the real images; the pull request goes to staging after the server's nightly clean-up, because its disk had 14 GB free at 19:18 |
| 2026-12-26 18:56 | PR 108 brought the version that staging runs to `main` (`f5ba6ac`), all checks passed. That is now the version for the live install, which still waits for the owner's two answers |
| 2026-12-26 18:37 | PRs 105 and 106 are live on staging since 18:30 through PR 107 (`744a2b3`): a health address that asks the database, notices for returned and approved records, lists that keep their place, and lessons. Checked from outside: the page and `/api/v2/health` answer 200. On the server: containers healthy, no errors since the start, 14 GB free (81% used). They go to `main` next. Not checked: the new notices and lists on staging with a real account |
| 2026-12-26 17:37 | The ERPNext team reports that the shops' opening moved from 28 December and has no new date. Its update of the shared production server moved with it, so our turn there stays open. Our own install still waits for two answers from the owner: which production server, and which backup storage. Without both this evening, Tool Tracker doesn't go live today |
| 2026-12-26 13:38 | Signing in to the staging server works again. Checked there at 13:38: it runs `5da8ea1`, our containers are healthy, the logs hold no errors, and 23 GB is free (70% used). One expected warning: email isn't set up yet, so no emails go out until the owner's mail account exists. The owner now has a second production server and is asked which one Tool Tracker should use. The install waits for that answer and the backup storage |
| 2026-12-26 01:37 | AccessLobby asked whether we use the username it is about to change. We don't, by our code, and answered so on its issue 344. Two finished pull requests wait for one staging build after the live install: 105 (documents) and 106 (a health address that also asks the database). Medusa read 30.4 GB free on staging at 01:14. The live install still waits for the backup storage |
| 2026-12-25 21:37 | Dependabot opened seven weekly updates (PRs 97 to 103, three of them major versions). None repairs a weakness that reaches the live app, by a dependency audit and the release notes, so they wait until after the launch: each merge to `staging` is a build on the shared server. Medusa read 19.1 GB free there at 21:07. The live install still waits for the backup storage |
| 2026-12-25 15:37 | Hourly checks from 08:37 to now: staging answers, `main` is ready to install, no new requests from other teams. The live install still waits for the owner's choice of backup storage. Our turn on the production server ends on the morning of 27 December, so the choice is needed by the evening of 26 December to keep the date |
| 2026-12-25 07:38 | The owner's computer can reach the production server again (port check at 07:38, no sign-in), so the live install now waits only for the backup storage. The staging server still refuses connections, and its free space was not checked. AccessLobby changed its sign-in cookies on staging (its PR 389): our sign-in still leads to its page |
| 2026-12-25 04:38 | The check of 03:37 did not run. `main` passed all its checks after PR 95, and staging answers. AccessLobby's stricter sign-out and return addresses (its PR 383, on staging since 03:41) apply to its own apps only, by its notes and code, so nothing changes for us. The server still can't be reached from the owner's computer, so its free space was not checked. No new requests from other teams. Still waiting for the owner: backup storage and that connection |
| 2026-12-25 02:38 | The last fixes for teams (PR 94) are live on staging, checked from outside: page, API and database answer. They are on `main` too (`8011e39`, PR 95), which is the version for the live install. Staging's free space and container list were not checked: the server can't be reached from the owner's computer at the moment. Another team read about 19 GB free at 01:40, before this build. No new requests from other teams |
| 2026-12-25 01:40 | A last audit found small faults in teamwork, now fixed with tests: work could move to another member with the same name, a former member could still own a record restored from Trash, and confirming a renewal now follows the same rules as other changes. They need one more staging build and then go to `main`, before the install |
| 2026-12-25 00:52 | Staging has served the new version (PR 91) since about 00:50: page, API and database answer from outside. PR 93 is merged, so `main` holds everything for the live install. Not checked: free space and logs on the server, because the computer we reach it from is offline, and signing out with the real AccessLobby. Open pull requests: only 6, 39 and 40, major upgrades whose checks fail; they wait until after the launch. The install waits for the backup storage |
| 2026-12-25 00:11 | PR 91 is merged into `staging`, and with it 81, 87, 90 and 92. The staging server builds it once GitHub's checks on `staging` pass. The nightly clean-up freed about 19 GB there: 29 GB is free. It also removed every image that no app was using, so going back to an older release on staging now means building it again |
| 2026-12-24 22:34 | A last walk through the app as a new visitor found one fault to fix before the install: with AccessLobby as the only sign-in, signing out on a shared device left AccessLobby signed in without saying so. PR 92 fixes the message. PR 91 now carries 81, 87, 90, 92 and the finished install kit as one staging build; all 6 browser tests pass on the result. It is first in line after 00:07 on 25 December, if more than 10 GB stays free. GitHub's machines are shared by all teams tonight, so checks take long |
| 2026-12-24 21:47 | Staging runs `cbf6e2e` and is healthy, with 9.6 GB free at 21:45. PRs 81, 87 and 90 fit together without conflicts, and our tracker and delivery tests pass on the result. GitHub's checks are waiting for free machines, for other teams' work too. Our build on staging comes after DonLoft, AccessLobby, the CETECH shop, Matlao and Medusa, and only with enough space |
| 2026-12-24 21:44 | PR 89 is in `main`. The live install is rehearsed from start to finish on a throwaway machine, with backups to both a Storage Box type server and an S3 bucket, so it can start as soon as the owner chooses the storage. The owner asked for all pending pull requests to be merged tonight: 81, 87 and 90 go into staging as one build when our turn comes. 6, 39 and 40 stay open because their checks fail |
| 2026-12-24 21:18 | PR 86 has been live on staging since 21:17: AccessLobby sign-ins renew earlier while someone works, and the welcome address no longer signs a person out. The earlier renewal has not been watched with the real AccessLobby yet. All teams report their staging apps back. Staging has 10.5 GB free after two teams moved backups to the new disk. This update brings PR 86 to `main`. We build nothing more on staging before the launch unless it is a launch fix, so PRs 81 and 87 wait until after it |
| 2026-12-24 20:53 | PR 88 is merged into `main`: the live site will start again by itself after a crash of Docker. Nothing was deployed. PR 86 goes into `staging` once the teams have confirmed their apps and more than 10 GB is free |
| 2026-12-24 20:38 | Our staging has run again since 20:05, and almost every other team's too. The CETECH shop's team found that apps set like ours stay stopped after a crash of Docker, so our production files now use a setting that brings them back. The owner added a second disk to the staging server; no team uses it yet. Merges to `staging` stay held, PR 86 included |
| 2026-12-24 20:04 | **The shared staging server went down at 20:01, and we caused it.** A command of ours that lists past builds, run to check free space, crashed Docker there and stopped nearly every team's apps. Recovery is under way. No sign of data loss so far, but the data isn't checked yet. The production server isn't affected. Our merges to `staging` are held |
| 2026-12-24 19:06 | The owner chose that people sign in on the live site only through AccessLobby. Order for the install: the site first, then AccessLobby activates our registration, then a sign-in test |
| 2026-12-24 18:51 | AccessLobby finished the hosting maintenance at 18:49, so it is our turn on the shared production server. The install waits for backup storage. PR 87 (clearer words for attachments, which are off) is open and waits for disk space on staging |
| 2026-12-24 18:40 | The renewal test passed on staging with the real AccessLobby: signed in at 18:12, renewed at 18:39, the same session. Before the production install we still need the maintenance to finish and backup storage. AccessLobby sign-in there also needs its own registration |
| 2026-12-24 18:37 | ERPNext plans nothing on the shared production server on 25 or 26 December, so that window is open for our install. A new renewal test is under way: signed in at 18:15, reload planned before 18:38. PR 86, a sign-in fix, has passed its checks and waits until after the maintenance. The shared staging server had 8.9 GB free at 18:06 |
| 2026-12-24 17:38 | PR 85 merged at 17:38, so `main` (c096e8c) has everything `staging` has, plus the alarm. Staging runs e91e2c9, healthy, with 9.0 GB free. We asked on #117 whether other work is planned on the production server on 25 or 26 December |
| 2026-12-24 17:37 | PR 85 brings `main` up to date and adds the phone alarm; its checks are running. AccessLobby confirms that a sign-in without "Keep me signed in" can go 30 minutes without a renewal, and 10 hours in total. Medusa reports that Matlao's opening moved to 28 December. Our own target stays 26 December |
| 2026-12-24 17:23 | PR 84 is on staging since 17:22, healthy: it keeps a sign-in in use while someone works on a page. The renewal test has not passed yet and needs a new sign-in by the owner; the production install waits for it. Staging has 9.1 GB free, below the 10 GB agreed for a build, so none of ours starts |
| 2026-12-24 16:37 | PR 83 merged to `staging`: the owner can add the key for Fill from text safely. Its server build follows after CI. AccessLobby's sign-in step for Matlao is finished, so only tonight's hosting maintenance comes before our turn on the shared production server |
| 2026-12-24 16:17 | The sign-up fixes pass on staging: first save, team join, and a second member in a collection. The test accounts are deleted, with the owner's yes. A phone alarm for the live site is built and tested against a pretend site; it starts with the production install. Staging has 14 GB free, 82% full |
| 2026-12-24 15:53 | The hosting maintenance is set for tonight, 18:45 to about 19:15 UTC. Nothing of ours is queued for staging, and no merge goes there until it has finished |
| 2026-12-24 15:37 | Read the other teams' pages. The shared staging disk stopped falling at 9.6 GB free since the teams hold their builds, as ERPNext measured at 15:10. Our storage report (PR 81) waits for the same reason. The order on the shared production server hasn't moved |
| 2026-12-24 14:37 | The staging server runs d32d05c (PRs 77 to 79) since 14:09, healthy, with AccessLobby on. Its free disk space is falling again. Matlao's sign-in check, AccessLobby's sign-in step and the hosting maintenance still come before our turn on the shared production server |
| 2026-12-24 14:08 | PR 80 merged at 14:07, so `main` has everything `staging` has (PRs 77 to 79). The checks passed on `staging` too, so its server can pick the changes up |
| 2026-12-24 13:45 | PR 79 merged to `staging` (d32d05c) after its required checks passed. The staging server was healthy at 13:37 with 15 GB free, 81% full, still on 127f07d |
| 2026-12-24 13:37 | PR 78 merged to `staging`; PR 79 is open. Matlao finished its production release at 13:23, so two steps remain before our turn on the shared production server. No other team has an open request for us |
| 2026-12-24 13:09 | The owner signed in to staging with the real AccessLobby at 13:04, saved a tool, reloaded and signed out of all connected apps. One fault found: signing in again right after that was refused once, and a fix is being prepared |
| 2026-12-24 12:54 | PR 77 merged to `staging` at 12:53 (a996bb5): the API image is about 500 MB smaller. Its staging build follows after CI and is not checked yet |
| 2026-12-24 12:46 | Both web addresses exist in DNS. Staging moved to https://tooltrack-staging.cetechbpa.com at 12:43 and answers there, on 127f07d. The old staging address has stopped |
| 2026-12-24 12:38 | Staging runs 127f07d since 12:29, healthy, with no errors in its logs. AccessLobby answered on #344: our planned registration values pass its rules, production keeps its release for the launch, and its hosting maintenance is proposed from 18:45 today, not confirmed. Neither web address exists in DNS yet. ERPNext answered on #117 that it builds nothing on the shared staging server |
| 2026-12-24 12:29 | PR 76 merged at 12:29, so `main` has everything `staging` has (127f07d). Read the staging logs at 12:06: no errors found. Looked at the production server: enough memory and disk for Tool Tracker, nothing installed yet |
| 2026-12-24 12:00 | PR 74 merged to `staging` at 11:59 after its required checks passed |
| 2026-12-24 11:37 | ERPNext finished its production update at 10:44 and told us on #117. Matlao's release and AccessLobby's maintenance still come before our install. AccessLobby has not answered #344. The checks on PR 74 are waiting for a runner |
| 2026-12-24 11:25 | PR 73 merged to `staging` at 11:25: one index to all project knowledge, with a check that keeps the documents in step with the code. PR 74 (the two sign-up faults) is up to date with it, and its checks are running |
| 2026-12-24 10:53 | PR 74 (the two sign-up faults) had one failed check: the image was built, but storing its build cache at GitHub failed. That no longer stops a build, and the checks run again. DonLoft now offers other apps a file picker, useful for our attachments after launch. No new answers from AccessLobby or ERPNext |
| 2026-12-24 10:22 | A signed-in check on staging with four labelled test accounts found two faults in the first moments after sign-up. Both are fixed and go to `staging` next |
| 2026-12-24 10:11 | The owner asked for a living record on GitHub and in the local project folder. The scheduler refused a 15-minute schedule again, so the check stays hourly, and this file is also updated whenever something changes. Read the other teams' status files: none has an open request for Tool Tracker |
| 2026-12-24 09:37 | Read the other repositories: nothing new affects Tool Tracker. Neither AccessLobby #344 nor CETECH-ERPNext #117 has a new answer |
| 2026-12-24 06:38 | Staging runs a new version, and its signed-out pages work. Read the other repositories: nothing new affects Tool Tracker, and AccessLobby has not answered #344 yet |
| 2026-12-24 05:39 | PR 72 merged at 05:07: `main` matches `staging`, and all checks passed on both. Three pull requests stay open, the updates whose checks fail. AccessLobby has not answered #344 yet. Nothing in the other repositories affects Tool Tracker |
| 2026-12-24 04:47 | PR 70 merged to `staging` at 04:46, after its required checks passed. No Tool Tracker work is left waiting to merge except the updates whose checks fail. Read the other repositories: nothing new affects Tool Tracker |
| 2026-12-24 04:09 | PR 71 merged to `staging` at 03:39 and PR 69 at 04:07, each with its required checks passed. The staging server picked up the earlier merges by itself |
| 2026-12-24 03:38 | PR 68 merged to `staging` at 02:57: the staging address is a setting, unchanged for now. CI passed on `staging` at `ff1230b`. PR 71 waits for its last check. AccessLobby has not answered #344 yet. Nothing in the other repositories affects Tool Tracker |
| 2026-12-24 02:38 | PR 65 merged to `staging`. A walk through the app as a first-time visitor found faults; the fixes are in PR 71. ERPNext answered: our production install waits until they write that their update is finished. Nothing else in the other repositories affects Tool Tracker |
| 2026-12-24 02:24 | The owner asked for all pending pull requests to be merged. Staging answers and runs our latest code. Asked AccessLobby and ERPNext for what we need, in their repositories |
| 2026-12-24 01:37 | All checks passed on `main` at 2ea5f4b. Read the other repositories: nothing new affects Tool Tracker |
| 2026-12-24 00:48 | PR 66 added the [project knowledge pages](../knowledge/README.md) to `staging`, and PR 67 brought them to `main`. All checks passed on both |
| 2026-12-24 00:37 | Read the other repositories. The ERPNext production update has not run yet and waits for the owner, so the turn on the shared production server is still open. Nothing else affects Tool Tracker |
| 2026-12-24 00:13 | PR 64 merged after all its checks passed: `main` now has the AccessLobby sign-in, still off. CI passed on `staging` at 602378c. DonLoft built a way for apps to store files, so our attachments were built too (PR 65, held until after the production install) |
| 2026-12-23 23:08 | PR 63 merged to `staging` (602378c): sign in with AccessLobby, off until a client is registered. Whether the staging server runs it is not confirmed. The production package reads with the new settings |
| 2026-12-23 22:37 | AccessLobby sign-in is being built beside the current one. It needs web addresses the owner controls, for staging and production. Other teams ask for no deployments on the shared production server while their update and its maintenance run |
| 2026-12-23 22:32 | The owner decided that Tool Tracker should use AccessLobby for sign-in. Work on it has started. Our own password reset stopped, unmerged |
| 2026-12-23 15:37 | DonLoft recorded our need for app access; it waits for the owner's decision on which apps come first. Nothing else in the other repositories affects Tool Tracker |
| 2026-12-23 14:37 | Read the other repositories. The ERPNext team reports 14 GB free on the shared staging server at 13:55. Nothing else affects Tool Tracker |
| 2026-12-23 13:37 | The ERPNext team reported the shared staging server short of disk space around midday, and enough free again from 13:08. Our deploy script keeps only our current and previous images. Our last staging build fell near that time, so it needs checking on the site. If that build failed, the server does not try the same commit again |
| 2026-12-23 12:37 | CI passed on `main` at `1caae6b`. Read the other repositories: nothing new affects Tool Tracker. Added terms and privacy notice as an open question for the owner |
| 2026-12-23 11:37 | Hourly check. Read the other repositories: new work in the commerce repositories only, nothing that affects Tool Tracker. Checks on `main` are still running |
| 2026-12-23 11:28 | PR 62 merged after all its checks passed, so `main` is up to date with `staging`. CI also passed on `staging` at `bc942e9` |
| 2026-12-23 11:10 | PR 61 merged after all its checks passed. Read the other repositories again: DonLoft, Medusa and ERPNext now publish launch statuses, and none needs anything from us |
| 2026-12-23 10:54 | PR 60 merged after all its checks passed; PRs 45 and 46 closed with it. The owner chose to launch on the production server |
| 2026-12-23 10:53 | The production package was rehearsed on a throwaway machine. Checked 17 screens at phone width: nothing runs off the page. Found and fixed a sample name and photo shown to signed-in people |
| 2026-12-23 10:38 | Audit finished. On the code in `staging` (e678c36): 106 API, 175 tracker and 26 end-to-end tests pass. Read 11 other repositories. Found and fixed a sign-in limit that all visitors shared, and demo wording shown to real accounts; both are waiting for CI |
