# Project knowledge base

What happened in Tool Tracker, why, what it taught us and what we would change. Written so that a developer, an AI agent or another team can continue or reuse the work without having been here.

First written 2026-12-23. New findings are added continuously, with a review every day (see [Keeping this current](#keeping-this-current)). For everything else the project has written down, start at the [project knowledge index](../../PROJECT_KNOWLEDGE_INDEX.md).

## Where to start

| You want to | Read |
| --- | --- |
| Work on this repository as an AI agent or new developer | [AI agent guide](AI_AGENT_GUIDE.md) |
| Reuse something in your own project | [Knowledge for other teams](TEAM_KNOWLEDGE_TRANSFER.md) |
| Know where the ideas came from | [Design background](DESIGN_BACKGROUND.md) |
| Avoid our mistakes in your own project | [Lessons learned](LESSONS_LEARNED.md) |
| See what we took from other teams, and where all teams share | [Lessons from other teams](LESSONS_FROM_OTHER_TEAMS.md) |
| Plan a similar project | [What we would do differently](WHAT_WE_WOULD_DO_DIFFERENTLY.md) |
| Know what was built, in order, and why | [Project history](PROJECT_HISTORY.md) |
| Judge how well it went | [Project retrospective](PROJECT_RETROSPECTIVE.md) |
| Know why the system is shaped as it is | [Technical decisions](TECHNICAL_DECISIONS.md) |
| Know what is broken, missing or weak | [Known issues and technical debt](KNOWN_ISSUES_AND_TECHNICAL_DEBT.md) |
| Pick the next improvement | [Recommendations](RECOMMENDATIONS.md) |

These pages explain and link. They do not replace the working documents, which stay the source of truth:

| Subject | Source of truth |
| --- | --- |
| What to do next | [Queue](../handoff/QUEUE.md) |
| What the owner decided | [Decision log](../handoff/DECISIONS_LOG.md) |
| What each feature does and how to undo it | [Implementation status](../handoff/IMPLEMENTATION_STATUS.md) |
| Launch readiness | [Launch status](../handoff/LAUNCH-STATUS.md) |
| Experience problems (`EA-` numbers) | [Experience audit](../quality/EXPERIENCE-AUDIT.md) |

## How to read the claims

- **Fact**: checked in code, Git history, a pull request, a CI run or a recorded message. Most statements here are facts and link to their evidence.
- **Conclusion**: our reading of the facts. Marked "Conclusion".
- **Recommendation**: what we think should happen. Kept in the recommendation pages, or marked.

"Merged" means the change is in the `staging` branch. It does not mean anyone has seen it working on the staging site.

## What was reviewed, and what was not

Reviewed on 2026-12-23:

- The project chat and all seven work threads: review and build, quality standard and server features, AI features, launch readiness, AccessLobby sign-in, file attachments, and this one.
- All 64 pull requests in this repository, the Git history (271 commits on `staging`), the last 300 workflow runs, the branch rules and the documents in `docs/` and `apps/tracker/docs/`.

Not reviewed, or only seen second-hand:

- **The original team's pull request discussions** (November). Their code, commits and changelog are here; their reviews are in another account's repository.
- **How v0.1 to v0.3 of the new frontend were made.** That happened in another tool. We have its documents and code, not the full conversations.
- **The daily routine of 15 to 17 December.** We have its pull requests (11 to 16). Who or what ran it was asked and never answered.
- **The live staging and production sites.** The workspace that wrote this cannot open them. Statements about staging come from the thread that deployed it on 21 December.
- **The file attachments work** was in progress while this was written and is described only as started.

## Keeping this current

A lesson is best written in the pull request that taught it. A scheduled task also reviews everything once a day, in the evening (UTC), from 26 December 2026. Until 25 December it was planned for every three days. Each run:

1. Follows [documentation maintenance](../../DOCUMENTATION_MAINTENANCE.md), and reads the threads, pull requests and commits since the last entry in the log below.
2. Adds new lessons with the next free number, updates issues and recommendations that changed, and adds history. Numbers are never reused.
3. Opens one documentation pull request, only when there is something new.
4. Reads what the other teams published, and updates [lessons from other teams](LESSONS_FROM_OTHER_TEAMS.md).
5. Tells them on the [shared page](https://github.com/WB-DevWorld/POII/issues/446) when something new here could cost them money, data or a day. Shop lessons also go to the Complicated Storefront's repository by pull request.

A day with nothing new stays silent: no pull request and no message.

This repository is public. Leave out server addresses, credentials, personal names (write "the owner"), private business material and working details of any open security gap.

## Update log

| Date (UTC) | Covers | What was added |
| --- | --- | --- |
| 2026-12-23 | 12 November to 23 December 2026, PRs 1 to 65 (65 only as opened) | First version |
| 2026-12-24 | The repository at `7c3330a`, all branches, and the owner's local project folder | Knowledge index, upkeep rules, architecture, database, API, integrations, development, testing, operations, security, standards and risks; L-027, L-079; KI-23 to KI-27; R-16 to R-19. Then overview, roadmap, glossary, design background, knowledge for other teams, and the ten main lessons in seven parts |
| 2026-12-25 | PRs 65 to 95, the shared server outage, work with the other teams, and every team's published lessons | L-028, L-029, L-040 to L-045, L-055, L-056, L-080 to L-085; KI-28; R-20 to R-22; history sections 14 to 18; lessons from other teams; what a restore brings back. Rhythm changed to daily |
| 2026-12-26 | PRs 105 to 108, the planned launch day, and the teams' shared page | L-046, L-086, L-090, L-091; KI-29, KI-30; R-23, R-24; history section 19; eight more entries from other teams |
| 2026-12-27 | PRs 109 to 113, staging of 27 December, and the teams' shared page | L-047, L-048, L-087, L-092; KI-31; R-25, R-26; history section 20; twelve more entries from other teams |
| 2026-12-28 | PRs 114 to 127, staging of 28 December, and the teams' shared page | L-049, L-057, L-088, L-093 to L-095, an addition to L-092; KI-32; R-27, R-28; history section 21; six more entries from other teams |
| 2026-12-29 | PRs 124 to 130, staging of 29 December, and the teams' shared page | L-058, L-089, an addition to L-057; KI-32 closed, KI-33; R-29; history section 22; five more entries from other teams |
| 2026-12-30 | The teams' shared page, and a trial of how the page server stops | L-096; KI-34; R-30; seven more entries from other teams |
| 2026-12-31 | The Matlao team's review of a staff test, at the owner's request | L-097; nine general lessons with our own result, and four about testing, in [lessons from other teams](LESSONS_FROM_OTHER_TEAMS.md#from-a-test-with-people-who-got-no-guidance) |
| 2026-12-31 | Speed targets from the ERPNext team, passed on by the owner | L-098; history section 23; [targets, how to measure, and our first test with many people](LESSONS_FROM_OTHER_TEAMS.md#speed-set-the-target-first-then-measure-as-people-meet-it) |
| 2026-12-31 | The teams' shared page, with three of its finds tried on our own code | An addition to L-096; KI-35, KI-36; R-31, R-32; nine more entries from other teams |
| 2027-01-01 | PRs 139 to 142, staging of 1 January, and the teams' shared page | KI-37; R-33, R-34; KI-34 and KI-35 brought up to date; history section 24; eight more entries from other teams |
| 2027-01-02 | The owner's yes to R-33 and R-34 | KI-37 and R-34: built |
