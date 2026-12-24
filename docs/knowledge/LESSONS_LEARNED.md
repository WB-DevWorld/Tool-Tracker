# Lessons learned

Each lesson comes from something that happened here. It names the task, the problem and what to do instead. Numbers are permanent; new lessons take the next free number in their group.

**The ten that would have saved us most:** [L-004](#l-004-re-read-the-owners-rule-when-you-build-the-feature-again) · [L-005](#l-005-ask-for-slow-outside-things-on-the-first-day) · [L-012](#l-012-one-rule-written-twice-will-drift) · [L-020](#l-020-a-stand-in-proves-your-code-not-the-connection) · [L-021](#l-021-walk-through-as-every-kind-of-person) · [L-022](#l-022-a-written-limitation-is-not-a-fixed-one) · [L-030](#l-030-auto-merge-waits-for-ever-when-branches-must-be-up-to-date) · [L-035](#l-035-never-run-a-deployment-from-a-personal-computer) · [L-052](#l-052-check-registration-rules-before-choosing-an-address) · [L-070](#l-070-merged-is-not-live)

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

## Delivery and operations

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
