# Lessons learned

Each lesson comes from something that happened here. It names the task, the problem and what to do instead. Numbers are permanent; new lessons take the next free number in their group. Another team's short cut through them is [knowledge for other teams](TEAM_KNOWLEDGE_TRANSFER.md). What we took from the others is in [lessons from other teams](LESSONS_FROM_OTHER_TEAMS.md).

**The ten that would have saved us most:** [L-004](#l-004-re-read-the-owners-rule-when-you-build-the-feature-again) · [L-005](#l-005-ask-for-slow-outside-things-on-the-first-day) · [L-012](#l-012-one-rule-written-twice-will-drift) · [L-020](#l-020-a-stand-in-proves-your-code-not-the-connection) · [L-021](#l-021-walk-through-as-every-kind-of-person) · [L-022](#l-022-a-written-limitation-is-not-a-fixed-one) · [L-030](#l-030-auto-merge-waits-for-ever-when-branches-must-be-up-to-date) · [L-035](#l-035-never-run-a-deployment-from-a-personal-computer) · [L-052](#l-052-check-registration-rules-before-choosing-an-address) · [L-070](#l-070-merged-is-not-live)

## The ten in full

An eleventh, [L-040](#l-040-in-full-a-command-that-only-looks-stopped-everyone), joined them on 25 December.

The ten above, in seven parts. Each one happened and is VERIFIED in pull requests or records, except where "root cause" or "recommendation" says otherwise. The short versions below keep their numbers and links.

### L-004 in full: an owner's rule lost in a rewrite

- **Context:** collections were built twice, first for the old API, then for the new one.
- **Challenge:** the second version let members remove items, and tied seeing to adding. The owner had ruled otherwise five days earlier.
- **Root cause:** the prototype's behaviour was taken as the specification. The rule lived in a decision and in the old code, with no test named after it.
- **Action:** the rule was restored in the API with two separate switches ([PR 69](https://github.com/WB-DevWorld/Tool-Tracker/pull/69)).
- **Outcome:** only the owner edits, deletes or removes items; end-to-end tests cover the refusals.
- **What we learned:** rewriting loses whatever is not written as a test.
- **Recommendation:** one test per owner rule, named after it. Port the tests before the feature.

### L-005 in full: slow outside needs asked for late

- **Context:** a launch date three days away and a finished application.
- **Challenge:** no domain name, mail account, backup storage or app registration.
- **Root cause:** each was asked for when the code reached it. Nobody listed them at the start.
- **Action:** all were put to the owner together, and each feature was built so that it can stay off.
- **Outcome:** the name and the registration came on 24 December. On the evening of 26 December, the planned launch day, the live site still waited for the choice of server and of backup storage. The launch depends on them, not on the code.
- **What we learned:** the slowest work is often waiting, and it can start on the first day.
- **Recommendation:** a list on day one of what only a person can provide: lead time, what it blocks, what depends on what.

### L-012 in full: the same rule in two places

- **Context:** the tracker calculated bills in the browser before a server existed.
- **Challenge:** the server must decide, so the rules were written again there. Both now exist.
- **Root cause:** no shared package, and speed was preferred while screens were being connected.
- **Action:** comments say that one mirrors the other. Both sides have their own tests.
- **Outcome:** no wrong bill is known. Nothing would warn us of one either.
- **What we learned:** a comment that says "mirrors" is a debt with no reminder.
- **Recommendation:** run one table of examples against both now, then share the code (R-05). RECOMMENDED, not yet done.

### L-020 in full: a stand-in cannot surprise you

- **Context:** sign-in, files, email and AI were built before any account for them existed.
- **Challenge:** how to test without the service.
- **Root cause:** a stand-in is written by the same person, from the same reading of the documents.
- **Action:** stand-ins were used for success and failure tests, and the features stay off.
- **Outcome:** code could be reviewed and merged. By 25 December only sign-in had met its real service, on staging. That took one afternoon and showed two things no stand-in had ([L-028](#l-028-a-stand-in-has-no-memory-and-no-clock)).
- **What we learned:** this method finds our mistakes, not our misunderstandings.
- **Recommendation:** make one small real call as early as possible, and say "built, not proven" until then.

### L-021 in full: green tests, blank page

- **Context:** first days on staging, then the launch review.
- **Challenge:** a visitor without an account saw a blank page, and signed-in people saw a sample person's name and photo.
- **Root cause:** everyone who tested was already signed in, on a computer, with data.
- **Action:** both were fixed (PRs 44 and 61). A full walk as a newcomer then found ten more faults, among them a first tool that could not be saved.
- **Outcome:** those were fixed in [PR 71](https://github.com/WB-DevWorld/Tool-Tracker/pull/71), and a browser test repeats the first visit in CI.
- **What we learned:** tests check what we thought of. A walk finds what we did not.
- **Recommendation:** before "ready", walk as a stranger, a new account, each role, on a phone and after a reload.

### L-022 in full: a limitation written down and forgotten

- **Context:** in November the team wrote that visitors might share one sign-in limit behind the proxy.
- **Challenge:** in December a new frontend server was built with the same weakness. A few wrong passwords by one person blocked everyone.
- **Root cause:** the note was in a document about the old app. No task or launch condition pointed to it.
- **Action:** the visitor's address is now passed on safely, proven by a test with five visitors ([PR 60](https://github.com/WB-DevWorld/Tool-Tracker/pull/60)).
- **Outcome:** each visitor has their own limit, and a made-up address does not help.
- **What we learned:** writing a problem down feels like dealing with it.
- **Recommendation:** every known limitation gets a number, a status and the moment it must be solved. Read the old ones when you replace a part.

### L-030 in full: green, approved and never merged

- **Context:** branches must be up to date, and auto-merge was on.
- **Challenge:** two finished fixes waited 36 hours. Nobody noticed.
- **Root cause:** INFERRED from their history: another merge made them out of date, and auto-merge does not update a branch.
- **Action:** they were merged with PR 60. The rule "come back and confirm" was added to the agent guide.
- **Outcome:** later pull requests were followed until merged.
- **What we learned:** automation that waits looks the same as automation that works.
- **Recommendation:** confirm every merge. A merge queue would remove the problem; we have not tried one.

### L-035 in full: a deployment on a sleeping computer

- **Context:** the first staging deployment on 19 December.
- **Challenge:** the build stopped when the personal computer that ran it went offline. Nothing happened until 21 December.
- **Root cause:** a long task depended on a session on someone's computer, and nobody was told that it had stopped.
- **Action:** the build was moved to the server, then automated with a timer there (PR 46).
- **Outcome:** staging has updated itself since.
- **What we learned:** two of the few days before launch went to a computer that was offline.
- **Recommendation:** run long work where it will live, detached and logged, and report silence as a failure.

### L-052 in full: the free address that blocked sign-in

- **Context:** staging used a free wildcard host name, so as not to wait for DNS.
- **Challenge:** the sign-in service checks a DNS record on the exact host. Nobody can add one to such a name.
- **Root cause:** the address was chosen before reading the service's registration rules.
- **Action:** the staging address became a setting, with written steps for moving (PR 68). The owner was asked for a name.
- **Outcome:** sign-in is built but cannot be tried until the name exists.
- **What we learned:** a shortcut in one place can block a feature in another.
- **Recommendation:** read the onboarding rules of every service you will need before choosing host names.

### L-070 in full: merged is not live

- **Context:** features were merged many times a day.
- **Challenge:** the workspace that writes the code cannot open the staging site, so "done" meant different things to different people.
- **Root cause:** one word for four states, and no arranged access to the test site.
- **Action:** built, merged, deployed and checked are now reported separately.
- **Outcome:** reports are honest, and show that several features have still not been seen working on staging.
- **What we learned:** precise words are cheaper than corrections.
- **Recommendation:** arrange access to the test site before the first deployment, and agree what each word means.

## Planning and product

### L-001 Compare copies by content before planning
**Task:** first review, 17 December. **Problem:** the local project folder looked like the project. Comparing every file with the repository showed it was an old release, 14 commits behind, with no Git history.
**Do:** establish which copy is current, by checksum or commit, before reading code for a plan. It took minutes and changed the plan.

### L-002 A finished-looking prototype can be most of the work still to do
**Task:** adopting v0.3. **Problem:** the frontend had every screen and 131 passing tests, but no server, real accounts or enforced permissions. It shared no data model with the existing API.
**Do:** for each screen ask "where is this saved, and who enforces the rule?" List the answers before promising dates.

### L-003 Give the owner the trade-off, not the technology
**Task:** choosing how to save real data. **What worked:** two options in plain words (slower and safe for teams, or quick and personal only), one recommended. The answer came within half an hour and was never reopened.
**Do:** offer two or three outcomes with their cost, recommend one, and keep building what both need.

### L-004 Re-read the owner's rule when you build the feature again
**Task:** collections. **Problem:** on 17 December the owner set rules: only the owner removes items, a switch lets others add, another allows comments. PR 23 followed them. On 22 December collections were rebuilt for the new API by copying the *prototype's* behaviour: members can take back what they added, seeing and adding share one switch, and there are no comments.
**Do:** keep each owner rule as a named test. When a feature is rebuilt, port the tests first.

### L-005 Ask for slow outside things on the first day
**Task:** launch. **Problem:** a domain name, an email account, backup storage and app registration were each asked for when the code needed them. Three days before launch all four were missing, and one depended on another.
**Do:** at the start, list everything only a person can provide, with its lead time and what it blocks. Ask once, in one list, and keep it visible.

### L-006 Check what a feature needs before offering to cut it
**Task:** real-user builds. **Problem:** we proposed hiding reminders because "they need an email provider". They are shown inside the app and need nothing. It had to be corrected half an hour later.
**Do:** trace the feature in the code before saying what it depends on.

## Architecture and data

### L-010 Put a seam between screens and storage first
**Task:** PR 21. **What worked:** a small `Store` interface was added while browser storage was still the only store. The server store later replaced it with the screens largely unchanged.
**Do:** when adopting a prototype, make this the first change, with no change in behaviour.

### L-011 Show a feature to real people only when it really saves
**Task:** PR 33 onward. **What worked:** one file, [`features.ts`](../../apps/tracker/lib/features.ts), lists what real-user builds show. A screen was added only once its data reached the server. `staging` stayed usable after every merge.
**Do:** tie the switch to the build, keep the list in one place, and test it.

### L-012 One rule written twice will drift
**Task:** payments, expenses, permissions. **Problem:** the billing rules exist in the tracker (`lib/finance.ts`, `lib/expenses.ts`) and again in the API (`ledger.ts`, `expenses.ts`). Visibility exists in `lib/team.ts` and `access.ts`. Comments say one "mirrors" the other; nothing checks it.
**Do:** put pure rules in one shared package. Until then, run the same table of examples against both.

### L-013 Make every write safe to repeat, from the first endpoint
**Task:** `/api/v2`. **What worked:** creating needs an `Idempotency-Key`, changing needs `If-Match` with the revision, and payments are only ever added or reversed. Later features inherited retry safety without extra design.
**Do:** decide these three conventions before the first route.

### L-014 After the server acts, read its answer back
**Task:** PR 38. **Problem:** recording a payment also moves the renewal date on the server. A client that then saved its own copy could put the old date back.
**Do:** when one call changes several things, reload the item instead of merging by guesswork.

### L-015 Store people by identity, not by name
**Task:** PR 53. **Problem:** the prototype assigned work to a person's name. The server uses user IDs, so the store now translates in both directions.
**Do:** use stable IDs even in a prototype. Names are for display.

**It happened again:** see [L-080](#l-080-a-lesson-on-a-page-does-not-stop-the-next-mistake).

### L-016 Small identifiers get lost in translation
**Task:** PR 50. **Problem:** repeating rows carry a hidden row ID in the browser. The first server version did not take it into account, so saving a record with a repeating group failed. Unit tests on both sides passed.
**Do:** for each kind of data, test a full round trip: create on screen, save, reload, edit, save.

### L-017 Restore cannot undo history that must not change
**Task:** PR 54. **Problem:** a backup says "make everything as it was", but payments and approvals are permanent on the server.
**Do:** decide per kind of data whether restore replaces, trashes or leaves it. Tell the person before they confirm.

### L-018 Pin records to the version of the form they used
**Task:** PRs 42 and 49. **What worked:** published template versions never change and each record keeps its version. Forms can be edited freely without damaging old records.

### L-019 Put "who may see" and "who may change" in one place
**Task:** PR 52. **What worked:** [`access.ts`](../../apps/api/src/workspaces/access.ts) holds the rules, and lists, totals, history and activity all use it. Something a person may not see answers exactly like something that does not exist.
**Do:** remember the side doors: totals, exports, activity feeds and share links leak as easily as the main list.

## Testing and finding faults

### L-020 A stand-in proves your code, not the connection
**Task:** email, AI, AccessLobby. **Problem:** all three pass tests against stand-ins we wrote. A stand-in contains our own assumptions, so it cannot reveal a wrong one.
**Do:** still write stand-ins, because they allow failure tests. But call the feature "built, not proven", and book the real trial early.

### L-021 Walk through as every kind of person
**Task:** staging and launch review. **Problem:** with all tests green, a signed-out visitor got a blank page (PR 44), and every signed-in person saw a sample person's name and photo (PR 61). Developers were always signed in, and always looked at the content rather than the corner of the page.
**Do:** before calling anything ready, walk it as: a stranger, a new account, a second account on the same browser, each role, on a phone, and after a reload.

### L-022 A written limitation is not a fixed one
**Task:** sign-in limits. **Problem:** the November documents said that all visitors could share one sign-in limit behind the proxy. The new frontend server was built in December without acting on it. The launch review found that a few failed attempts by anyone blocked everyone.
**Do:** when you write down a limitation, open a queue item saying what must be true before launch. Read the old limitations when you replace a component.

### L-023 Reproduce first, then fix, then reproduce again
**Task:** PR 60. **What worked:** five visitors with different addresses gave 401 401 401 429 429 before the fix and five 401s after. The test also proved that a made-up address does not help an attacker.

### L-024 Rehearse the bad day
**Task:** production package, PR 61. **What worked:** on a throwaway machine we ran a first install, a backup, a restore that was actually opened, and a release broken on purpose. The way back is known to work there.
**Do:** never trust a rollback you have not triggered. Say what the rehearsal left out; ours left out the real server, DNS, certificate and backup storage.

### L-025 Tests meet the app's own limits
**Task:** PR 20. **Problem:** an end-to-end test failed because it created accounts faster than the sign-up limit allows.
**Do:** reuse accounts in tests. Do not weaken the limit to make a test pass.

### L-026 A test tool that is installed is not a test
**Task:** accessibility. **Problem:** `axe-core` is a dependency of the tracker, but no test uses it, and the manual keyboard and screen reader check (EA-008) is still open.
**Do:** wire a tool into CI in the same change that installs it.
**Since then:** the first-visit browser test has used it in CI since 24 December (PR 71). The screen reader check is still open.

### L-027 A contract nobody compares with the code will drift
**Task:** knowledge base, 24 December. **Problem:** the API contract was drafted before the server. A week later 23 working operations were missing from it and 11 in it had never been built. No test read it, so nobody knew.
**Do:** generate a contract from the code, or compare the two in CI. The route list in [API](../architecture/API.md) is now compared on every pull request.

### L-028 A stand-in has no memory and no clock
**Task:** AccessLobby on staging, 24 December. **Problem:** 14 end-to-end tests passed against our stand-in. With the real service, signing straight back in after signing out everywhere was refused, because its page still offered the sign-in that had just ended ([PR 79](https://github.com/WB-DevWorld/Tool-Tracker/pull/79)). It also ends a sign-in 30 minutes after the last renewal, and our check could miss the two minutes in which we renewed ([PR 84](https://github.com/WB-DevWorld/Tool-Tracker/pull/84), [PR 86](https://github.com/WB-DevWorld/Tool-Tracker/pull/86)).
**Do:** with the real service, try leaving and returning at once, waiting longer than each limit, and a second person. Those are the cases a stand-in answers too kindly.

### L-029 Test on a slow connection
**Task:** first visit, [PR 74](https://github.com/WB-DevWorld/Tool-Tracker/pull/74). **Problem:** straight after sign-up the app looked ready while the workspace was still loading. A quick first save was refused, and someone joining a team landed in the wrong workspace. Tests on a fast machine never saw that moment.
**Do:** add a delay to every request in one browser test. Ours uses 300 ms, and both faults failed it at once.

## Delivery and operations

### L-040 in full: a command that only looks stopped everyone

- **Context:** 24 December, 20:01 UTC. We checked for free space on the staging server that nine teams share.
- **Challenge:** `docker buildx history ls`, which only lists past builds, crashed Docker. 71 containers, belonging to nearly all of those teams, stopped.
- **Root cause:** two things. The command crashed Docker; why is not established. And apps set to `restart: unless-stopped` did not return after the crash. A nightly job would then have removed the stopped containers at 23:50 UTC.
- **Action:** we said at once that it was us, started only our own app, and asked the owner before touching the three that no team had claimed. Databases started first.
- **Outcome:** ours was back in four minutes and all 71 by 20:37 UTC. No team reported lost data. The teams agreed on [rules for shared servers](../operations/SHARED-SERVERS.md).
- **What we learned:** "it only reads" is a guess about a tool until it has been tried somewhere harmless. Damage spreads through what runs later, such as a nightly clean-up.
- **Recommendation:** on a shared server use only commands from an agreed list. Look for space with `df -h`. After an outage, ask first what the next scheduled job will do.

### L-030 Auto-merge waits for ever when branches must be up to date
**Task:** PRs 45 and 46. **Problem:** both were green by 22:52 on 21 December with auto-merge on, and were still open 36 hours later. The branch rules require an up-to-date branch, and `staging` had moved four minutes after their last update. **Conclusion:** auto-merge does not update a branch by itself, so nothing would ever have merged them.
**Do:** after enabling auto-merge, come back and confirm the merge. Better: use a merge queue, or merge one at a time and update the next.

### L-031 A new security advisory stops everyone, so fix it once
**Task:** PRs 41 and 47. **Problem:** twice on 21 December a newly published advisory (one in the base image, one in `mysql2`) turned every open pull request red with no change on our side. The second also failed `staging` itself.
**Do:** when an unrelated check fails everywhere, look for a new advisory first. Fix it in one place, tell the others, and let them take it from there.

### L-032 A check that is not required is only advice
**Task:** quality gate. **Problem:** we believed that a missing answer blocked a merge. The branch rules require three checks, and the gate is not one of them.
**Do:** after adding a gate, open a pull request that should fail and try to merge it.

### L-033 Slow checks shape the whole day
**Task:** 21 and 22 December. **Fact:** a successful pull request run took 16 minutes at the median and up to 47. Because branches must be current, dependent pull requests queue behind each other. Changing one document runs everything.
**Do:** keep required checks but let them finish at once when no code changed. Prepare the next slice while the last is checking; that is what kept us moving.

### L-034 Let the server fetch its own releases
**Task:** PR 46. **What worked:** a timer on the staging server asks GitHub whether the newest commit passed CI, builds it, checks health and goes back on failure. No server key is stored in GitHub, and nobody needs to be online.
**Watch:** a commit that fails once is not tried again, even if the cause was temporary, such as a full disk. A new commit is needed.

### L-035 Never run a deployment from a personal computer
**Task:** first staging deployment. **Problem:** the build ran under a session on someone's computer. It went offline on 19 December and nothing continued until 21 December.
**Do:** start long work on the server itself, detached and logged. Use the personal computer only to start it.
**It is still a dependency:** the servers can be reached from one computer only. On 25 December its sign-in to them failed from about 00:10 UTC, and nobody could look after either server until it worked again. Name a second way in, and test it, before you need it.

### L-036 Generic names collide on shared servers
**Task:** staging. **Problem:** the frontend asked for `api` and reached another product's API on the same network. It looked like a fault in our code.
**Do:** give each service a name that includes product and environment. In a health check, confirm *which* application answered.

### L-037 Measure on the real host
**Task:** PR 45. **Problem:** the first download was 950 KB against a budget of 400 KB, because the small server we wrote sent files uncompressed. No local test noticed.
**Do:** measure transfer size on the first deployment. If you replace a web server, list what the old one did for free: compression, caching, ranges, visitor addresses.

### L-038 Promote often
**Task:** `main`. **Problem:** `main` stood still from 17 to 23 December while other teams read it to learn our state. The catch-up covered more than twenty pull requests.
**Do:** promote after each day of green work, or publish clearly that `staging` is the branch to read.

### L-039 Shared servers need shared manners
**Task:** staging and production. **Fact:** the staging server ran short of disk space on 23 December, and several teams planned production updates on one server for the same day.
**Do:** remove your own old images, look at what runs before you install, publish when you will deploy, and wait your turn.

### L-041 Decide what returns after a crash
**Task:** production package, [PR 88](https://github.com/WB-DevWorld/Tool-Tracker/pull/88). **Problem:** `restart: unless-stopped` sounds safe, but on 24 December those containers stayed down after Docker crashed. **What worked:** with `restart: always`, our rehearsal of a killed Docker had the site healthy again in under a minute.
**Do:** kill Docker once on a throwaway machine and see what comes back.

### L-042 On a shared server, a build is a cost to everyone
**Task:** staging, [PR 77](https://github.com/WB-DevWorld/Tool-Tracker/pull/77) and [PR 91](https://github.com/WB-DevWorld/Tool-Tracker/pull/91). **Problem:** our API image carried the packages of the old web app, about 500 MB it never used, and each merge built it again on a disk that was 91% full.
**Do:** put into an image only what it runs. Merge waiting changes as one build, and announce it. Better still, build elsewhere and let the server only fetch.

### L-043 Clean up only what you can name as yours
**Task:** storage, [PR 81](https://github.com/WB-DevWorld/Tool-Tracker/pull/81). **Problem:** our deployment script cleared the build cache of every team on the server. We meant to be tidy, and others had to build from nothing. Docker's own figure for what can be freed was also too high.
**Do:** remove by exact name, never "everything unused". Unknown means keep. For data volumes, ask for a yes that names each one: a general "clean up" was once read as covering volumes nobody had listed.

### L-044 A restore brings back what people ended
**Task:** backups, 25 December, after reading [DonLoft 26](https://github.com/WB-DevWorld/DonLoft/blob/main/docs/knowledge/LESSONS_LEARNED.md#26-a-restore-can-undo-a-decision). **Problem:** our restores were rehearsed and passed, and nobody had asked this question. In a trial on PostgreSQL 16, a member removed and a link closed after the backup were both back after a restore that reported success.
**Do:** list what may only go one way: removed, withdrawn, signed out, deleted. Say in the recovery steps what happens to each. Ours now do: [after a restore](../BACKUP-RESTORE.md#what-a-restore-brings-back).

### L-045 Never restore over the database you still have
**Task:** the same trial, prompted by the [Medusa team](https://github.com/WB-DevWorld/POII/issues/446). **Fact:** a backup file cut off at 60% was restored in two ways. Into a new, empty database: an error, and the live data untouched. With `pg_restore --clean` over a copy of the live database: the table was emptied first, and 0 of 49,999 rows were left. Our steps already use a new database; now we know why that matters.
**Do:** restore into a new database, check it, then switch. Try it once with a damaged file.

### L-046 Rehearse the release whose migration fails
**Task:** daily review, 26 December, after reading DonLoft 38 and POII. **Problem:** we had rehearsed a broken release and seen the app go back by itself, but that release's migration had worked. In a trial with real Docker Compose and Prisma, a failing migration left no version running: Compose had already replaced the old containers, and the old version could not return, because Prisma refuses every later run while a failed migration is recorded.
**Do:** run the migration by itself, before anything is stopped, and go back without running it again. Ours does so since the same day: [KI-29](KNOWN_ISSUES_AND_TECHNICAL_DEBT.md). A failed migration can also leave its first steps behind, so undo those before you mark it as undone.

### L-047 A script installed by hand is not live when it is merged
**Task:** updating the staging server, 27 December. **Problem:** our deploy script no longer cleared other teams' build cache, or so we thought: the change was merged on 24 December. On 27 December the server still ran the version from before it. The script fetches every new release of the app, but never itself. The README said so, and still nobody noticed for three days, because nothing compares the two.
**Do:** list what is copied to a server by hand (scripts, timers, settings) and let something compare each copy with the repository and say so when they differ ([R-25](RECOMMENDATIONS.md)). Until then, installing it is part of the same task as merging it. This is [L-070](#l-070-merged-is-not-live) for the tools themselves.

### L-048 A limit for each visitor needs the right idea of a visitor
**Task:** request limits, [PR 111](https://github.com/WB-DevWorld/Tool-Tracker/pull/111). **Problem:** a limit for each internet address punishes an office or a mobile network that shares one address, and robots that use many addresses stay under it.
**Do:** count signed-in people by their session, and only strangers by address. Let the page keep what was typed when a request is refused, and give health checks a count of their own. Don't call it protection against a flood: that comes from pages that cost the server little and a processor cap for each container, so that a rush here leaves room for the neighbours.

### L-049 Join finished work before a costly build
**Task:** 28 December, [PR 115](https://github.com/WB-DevWorld/Tool-Tracker/pull/115). **What worked:** nine finished pull requests went to staging as one build instead of nine, because each build costs every team on that server space and time. Joining them showed clashes in three code files and one gap: a new route was missing from the new permission test. The four database changes were run over data written by the version then on staging, and that version passed its tests on the changed database.
**Do:** let one person or thread join the finished pieces, test them together, and try the database changes on old data. Each piece keeps its own pull request, so it can still be read and undone by itself.

## Security, identity and privacy

### L-050 Seeing and changing need separate rules
**Task:** PR 18. **Problem:** delete used the same "owner or public" condition as viewing, so public meant deletable.
**Do:** write the permission table (action by role) first, and test every "no" in it.

### L-051 Never join two accounts because the email matches
**Task:** PR 63. **What worked:** connecting AccessLobby to an existing account needs a current session *and* a fresh sign-in at the service. An unverified email is refused.

### L-052 Check registration rules before choosing an address
**Task:** AccessLobby. **Problem:** staging used a free wildcard host name to avoid waiting for DNS. The sign-in service must verify a DNS record on the exact host, which nobody can add to such a name. The shortcut has to be undone before sign-in can even be tried.
**Do:** read the onboarding guide of each service you will need before choosing host names. Return addresses are registered exactly too.

### L-053 Read the version that is running, not the newest documents
**Task:** AccessLobby. **Problem:** staging of the service offered sign-in receipts lasting 12 hours; its production release offered only 15 minutes. Code written for staging alone would have signed people out in production.
**Do:** ask which release runs in each environment, and support the older one.

### L-054 A public repository is public everywhere
**Task:** documentation. **Problem:** descriptions, deployment files and logs are as public as the README. Rules about what to leave out arrived after a good deal had been written.
**Do:** set the rule on day one and check it by script. The Complicated Storefront repository has a good one (`scripts/check_public_safe.py`); we do not yet have an equivalent.

### L-055 "Sign out" may leave the door open
**Task:** shared sign-in, [PR 92](https://github.com/WB-DevWorld/Tool-Tracker/pull/92). **Problem:** our privacy page told people on a shared computer to sign out. With a shared sign-in service that ends only our own session, so the next person could walk back in without a password.
**Do:** say what stays signed in, and offer "sign out of all connected apps" beside it. Read your help texts again whenever sign-in changes.

### L-056 A privacy notice may promise only what the software does
**Task:** drafting the notice, 24 December. **Problem:** usual templates promise deletion after a fixed time. Our app has no such job, so the sentence would have been untrue on the first day.
**Do:** write each promise from the code that keeps it. Where there is none, build it or leave the promise out. Ask a lawyer about registration duties early.

### L-057 Error messages carry people's data
**Task:** the error log ([PR 118](https://github.com/WB-DevWorld/Tool-Tracker/pull/118)) and the backup log ([PR 115](https://github.com/WB-DevWorld/Tool-Tracker/pull/115)), 28 December. **Problem:** an error written out whole can hold what someone typed. We found names or email addresses possible in the lines of our API, the sign-in library and the reminder emails, and in what `pg_restore` says about a refused row. In a trial with invented rows, a failing `prisma migrate deploy` printed an email address too, and PostgreSQL wrote it to its own log.
**Do:** write the kind of error, the place in the code and a number that people can quote, never the message. Make each part fail once with an invented address, then search every log for it. Our design is [TD-16](TECHNICAL_DECISIONS.md#td-16-our-own-error-log-without-messages). Where a message is needed for a repair, as in the deploy log, let only the administrator read it ([PR 124](https://github.com/WB-DevWorld/Tool-Tracker/pull/124)). Set that on the log file itself: a strict `umask` for the whole deploy script would also reach the code it fetches, and the apps could then be unable to read their own files. What we learned from others is under [lessons from other teams](LESSONS_FROM_OTHER_TEAMS.md).

### L-058 A decision can make an approved sentence untrue
**Task:** the public security page, 29 December. **Problem:** the owner approved its wording at 18:43 UTC, and confirmed the rule for deleting accounts in another conversation one minute later. The approved page still said that an account cannot be deleted in the app. It was noticed because one place sees all conversations. The new sentence got its own approval, and the two changes now go live together ([PR 129](https://github.com/WB-DevWorld/Tool-Tracker/pull/129), [PR 130](https://github.com/WB-DevWorld/Tool-Tracker/pull/130)).
**Do:** keep a list beside the page: which sentence depends on which setting. Whoever changes the setting looks there. Tie the two changes to one release, and ask again for the new sentence, because the old approval does not cover it.

## AI features

### L-060 Make the model show its source, then check it in code
**Task:** PR 59. **What worked:** the model must quote the words each detail came from. Ordinary code drops the detail if the quote, number or date is not in the text. A person checks before anything is saved.
**Do:** do not ask a model whether it is sure. Check something that can be checked.

### L-061 Your own counter is not a spending limit
**Task:** PR 59. **Fact:** the daily limits are counted in memory and start again after a restart.
**Do:** set the real ceiling at the provider. Treat the app's counter as courtesy.

### L-062 Let new packages age a little
**Task:** PR 59. **What worked:** a dependency was held at its previous version because the new one was less than a day old.

### L-063 Copy the rules, not the features
**Task:** studying another product's AI. **What worked:** most of its features did not fit, but its rules did: use only given facts, a person confirms, label it, off without a key, clear messages when the provider fails.

## More on testing and finding faults

The numbers of the first testing group are used up, so it continues here.

### L-090 Do not let a test choose a port and then give it back
**Task:** end-to-end tests, [PR 106](https://github.com/WB-DevWorld/Tool-Tracker/pull/106). **Problem:** the tests looked for a free port, released it, and then started the API on it. One CI run failed with "API exited during startup". Something else may have taken the port in between; that is likely, not proven, because the tests threw the API's own output away.
**Do:** try another port when the first is taken, and only for that fault. Always print what the program under test said before it stopped.

### L-091 Ask five questions of every screen
**Task:** the tracker's own screens, 26 December, with five questions from the owner: where am I, what do I do here, what comes next, how do I go back, how do the stages connect? **What it found:** when a supervisor returned work, the person who had sent it was told nothing. Lists also forgot their filter after saving. The audit had checked each screen by itself, and neither fault belongs to one screen.
**Do:** follow one piece of work from person to person, not only one person through the screens. Fixed in [PR 106](https://github.com/WB-DevWorld/Tool-Tracker/pull/106).

### L-092 A test that fails once may have found something
**Task:** bringing the updates to `main`, 27 December. **What happened:** a browser test failed once and would probably have passed on a second run. Instead of starting it again, we slowed the browser's processor six times. Then it failed three times out of three, and showed a real fault: someone on a slow device who went back at once could lose the filter of their list ([PR 113](https://github.com/WB-DevWorld/Tool-Tracker/pull/113)).
**Do:** before you run a failed test again, make its conditions worse (slower processor, slower network) and see whether it fails every time. Keep the slow version as the test for the repair. Compare [L-090](#l-090-do-not-let-a-test-choose-a-port-and-then-give-it-back), where the fault was in the test itself.
**It happened again on 28 December:** two more tests in [PR 115](https://github.com/WB-DevWorld/Tool-Tracker/pull/115) failed once. One showed a real fault ([L-094](#l-094-attach-a-page-listener-once)). In the other, the test did two steps in the wrong order while emails went out every second.

### L-093 Test with the version you ship
**Task:** 28 December, [PR 124](https://github.com/WB-DevWorld/Tool-Tracker/pull/124). **Problem:** our images run Node 24, but several workspaces ran the tests on Node 22 and noted it as a detail. In Node 24, `pipeline()` throws when the visitor has already left; in Node 22 it does not. So the page server could stop, every local test passed, and only GitHub, which uses Node 24, showed it once.
**Do:** run tests on the version in the image, and let the start of a test run refuse another one. "Tested on another version" in a pull request is an open point, not a footnote. A single request should never be able to stop a server.

### L-094 Attach a page listener once
**Task:** Back on a slow device, 28 December, [PR 115](https://github.com/WB-DevWorld/Tool-Tracker/pull/115). **Problem:** a window listener in a React effect without a dependency list is taken off and put on again at each draw. When another listener for the same event made React draw first, ours was not called for that event. Back did nothing until it was pressed again, in 6 of 192 tries on a slowed processor.
**Do:** attach the listener once and let it call the newest function through a ref. Test it with an ordinary listener that is registered before the app. One in the capture phase passes on the faulty code too.

### L-095 Use it yourself where it is installed
**Task:** checking [PR 120](https://github.com/WB-DevWorld/Tool-Tracker/pull/120) on staging, 28 December. **What it found:** right after saving an item, the app sometimes asked whether to discard unsaved changes. The item was saved. All browser tests had passed, because they never looked for a question that should not be there. Locally it came in 1 of 4 runs ([PR 127](https://github.com/WB-DevWorld/Tool-Tracker/pull/127)).
**Do:** after each build, do the new thing once by hand with an invented account, and let tests fail on any question or message they did not expect.

### L-096 Try how your server stops
**Task:** 30 December, after a hint from the Matlao team. **Problem:** the first program in a container ignores the stop signal unless it handles it itself. Our page server did not. In a trial as first program, with Node 22 and 24, it went on taking requests after the signal, and a request that was still running when it was ended by force, as Docker does after 10 seconds, got no answer. Every test had passed, because the tests end the server in their own way.
**Do:** start the server the way the container does, send the stop signal while a request is running, and check three things: the answer arrives, nothing new is accepted, and the program ends by itself. When you raise the idle time of connections, lower it again at the signal, or the end waits for it ([KI-34](KNOWN_ISSUES_AND_TECHNICAL_DEBT.md)).
**A wrong assumption, found a day later:** we had read that the API handles the signal, and wrote to each other that it should be fine. After a hint from AccessLobby we tried it. An API that nobody had used stopped in 0.1 seconds, and that alone would have confirmed our belief. After one sign-up it needed 8 to 10 seconds: NestJS cleans up and then sends itself the signal again, which a container's first program ignores, so the program waits for its idle database connections ([KI-35](KNOWN_ISSUES_AND_TECHNICAL_DEBT.md)). Try it with a program that has been used, and try each program.

### L-097 A good refusal can get lost on the way to the page
**Task:** checking our messages against another team's staff test, 31 December. **Problem:** the server gave an exact reason for many refusals. The page chose its words by status number alone, so people read general ones: a used invitation link told them to reload. Each side looked right by itself.
**Do:** choose the words by the reason, not by the number. Let a test read every reason that the server can give for a 403 or 409, and fail when the page has no words for one ([PR 132](https://github.com/WB-DevWorld/Tool-Tracker/pull/132)).

### L-098 Test with many people behind one address
**Task:** the first test with many people at once, 31 December. **Problem:** our sign-in library allowed 100 session checks for each internet address, and began again only after ten quiet seconds. A busy office never has ten quiet seconds, so people who were signed in were refused. We had written the same lesson for our own limits ([L-048](#l-048-a-limit-for-each-visitor-needs-the-right-idea-of-a-visitor)) and had not looked at the library's.
**Do:** list the limits that your libraries bring along, what each one counts, and when it begins again. Send many signed-in people from one address in a test. Count signed-in people by session, and keep the strict limit for password guesses ([PR 134](https://github.com/WB-DevWorld/Tool-Tracker/pull/134)).

## Working together, people and agents

### L-070 Merged is not live
**Task:** every report. **Problem:** the workspace that writes the code cannot open the staging site, so for days "merged" was the strongest honest word. Several features have never been seen working there.
**Do:** use separate words for built, merged, deployed and checked. Arrange access to the test site before the first deployment.

### L-071 Try the ordinary explanation before reporting a block
**Task:** server access. **Problem:** we twice reported that the server refused the key and asked for a change on the server. The key was unlocked in the computer's key agent, and our commands were not using it.
**Do:** before asking a person to change something, ask what differs between your attempt and one that works.

### L-072 Say what will really run
**Task:** status updates. **Fact:** updates were wanted every 15 and 30 minutes. The scheduler here allows one run an hour at most. We said so and combined the two.
**Do:** state the real interval, and put a time on every status so a missed run is visible.

### L-073 "Next I will" is not a schedule
**Task:** 21 to 22 December. **Problem:** a thread reported that approvals were next, then stopped. Nothing happened for over eight hours until it was asked to continue.
**Do:** finish with the next step started, scheduled, or clearly handed to someone.

### L-074 One owner for each shared file
**Task:** launch work in parallel threads. **What worked:** one thread owned the status file and others sent it their changes. The thread building sign-in made the matching deployment changes itself. Neither overwrote the other.

### L-075 Decide direction before building the stopgap
**Task:** password reset. **Problem:** we asked "add password reset?" when the real question was "is it time for the shared sign-in service?" The reset was started, then thrown away the same day.
**Do:** when a gap touches something already planned, offer the plan as an option.

### L-076 Pause old automation before starting new
**Task:** 17 December. **What worked:** the earlier routine was stopped with a marker file it was already told to obey, so two agents did not edit the same code.
**Do:** write down who runs each automation and how to stop it. We never learned who ran that one.

### L-077 If a message does not fit, ask
**Task:** 23 December. **Problem:** a broad "approve everything, merge" arrived that quoted work on two other products. **What worked:** it was not treated as approval for those products, and the sender was asked.

### L-078 Documents go stale one merge at a time
**Task:** this review. **Problem:** six days after PR 18, the README still said any signed-in user could delete public collections, and it did not mention the new frontend at all.
**Do:** search the documents for the behaviour you changed, in the same pull request.

### L-079 A folder on a computer is an archive until it is compared
**Task:** knowledge base, 24 December. **Problem:** the owner's project folder held a clone that was behind, several old exports, five identical copies of one file and unique early design notes, all looking equally current.
**Do:** keep one clone and update it from GitHub. Compare the rest by content, take over what is unique, and label it as an archive. Do not delete it without asking.

### L-080 A lesson on a page does not stop the next mistake
**Task:** the audit of 25 December, [PR 94](https://github.com/WB-DevWorld/Tool-Tracker/pull/94). **Problem:** [L-015](#l-015-store-people-by-identity-not-by-name) already said that people must be stored by identity. The tracker still chose people by name, so saving an item of one of two members with the same name moved it to the other.
**Do:** when you write a lesson, search the code for other places with the same fault, and end it with a test, a check or a known issue. A lesson with none of these is only a story.

### L-081 Look for the discussion before opening one
**Task:** working across nine teams. **Problem:** on 24 December three teams, ours included, opened separate discussions about the same disk within two minutes; the others were closed in favour of [one](https://github.com/WB-DevWorld/AccessLobby/issues/367). On 25 December two teams set up a shared page for lessons within minutes of each other. A third looked first, and joined one instead of opening its own.
**Do:** search first and join what exists. In a joint discussion, ask each team by name, record objections, and write down who does what by when. Silence is not agreement.

### L-082 An approval has a subject, a scope and an end
**Task:** the owner's approvals of 24 December. **What worked:** "merge all pending pull requests for the next 8 hours" was recorded with its end time. It was not used for the production install, and failing checks still counted.
**Do:** write down what was approved, for what and until when. If a step needs a wider reading than the words, ask.

### L-083 Agreement among agents is not a decision
**Task:** the cross-team architecture debate, 24 and 25 December. **Fact:** the teams' agents worked through 29 decision records together, and all are still "Proposed", because the owner has approved none. Agents built on similar models also tend to agree, so agreement is weak evidence.
**Do:** mark a record as agreed between teams and as approved by the owner separately. Give the most weight to a trial or a real user.

### L-084 Be slow to call something required
**Task:** shared product data, 24 December. **Problem:** every team could name fields that all products "must" have. Each request was reasonable; together they would have made every new product slow to enter.
**Do:** require something only when the law asks for it, its absence can hurt somebody, or a small trial shows the need. The teams chose twenty real products as that trial, before building more.

### L-085 Ask for proof with every finding
**Task:** the audit of 25 December. **What worked:** the owner asked that each finding name the file, the reason and a way to check it. Three faults could be fixed and tested the same night, because each came with its cause and a check.
**Do:** ask the same of any review, by a person or an agent.

### L-086 A borrowed deadline needs watching
**Task:** the production install, 26 December. **Problem:** we asked the owner to decide by 18:00 UTC, because another team needed the shared server the next morning. That team's date moved the same day, and our request still named the old one until we looked.
**Do:** beside a deadline that comes from someone else, write whose it is and where it is announced. Check it again before you press anyone, and withdraw it as soon as it no longer holds.

### L-087 End a routine on an event, not on a date
**Task:** the hourly launch check. **Problem:** its instructions said to delete it on 27 December, because the launch was planned for the 26th. The launch had not happened. Following the text would have ended the check just when it was still needed.
**Do:** write "until the live site is installed and checked", not a date. When an instruction's reason no longer holds, ask before you follow it. The same goes for "after the opening" in a document once the opening moves (DonLoft 56).

### L-088 Agree on the seam before two people change one form
**Task:** 28 December. Two threads needed the same subscription form: one to shorten it ([PR 120](https://github.com/WB-DevWorld/Tool-Tracker/pull/120)), one to add three fields ([PR 117](https://github.com/WB-DevWorld/Tool-Tracker/pull/117)). **What worked:** before either had code, they agreed that the new fields would be one component on one line, where it would go, and when the folded part must open. The second merge moved one line.
**Do:** agree on the place, the name and who owns the stored format first. It takes two messages. Say also which of the two goes in first.

### L-089 Ask for approval where the work will be done
**Task:** installing a script on the shared server, 29 December. **Problem:** the owner had said yes on a decision card. The part that does the work on another computer could not see that answer, and rightly refused to touch the server. The owner had to say the same thing a second time.
**Do:** before you ask, find out who must be able to see the answer, and ask once, there. A helper that stops because it cannot see an approval is doing its job; do not talk it round.
