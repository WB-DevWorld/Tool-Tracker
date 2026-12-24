# Project knowledge base

What happened in Tool Tracker, why, what it taught us and what we would change. Written so that a developer, an AI agent or another team can continue or reuse the work without having been here.

First written 2026-12-23, covering 12 November to 23 December 2026. New findings are added about every three days (see [Keeping this current](#keeping-this-current)). For everything else the project has written down, start at the [project knowledge index](../../PROJECT_KNOWLEDGE_INDEX.md).

## Where to start

| You want to | Read |
| --- | --- |
| Work on this repository as an AI agent or new developer | [AI agent guide](AI_AGENT_GUIDE.md) |
| Reuse something in your own project | [Knowledge for other teams](TEAM_KNOWLEDGE_TRANSFER.md) |
| Know where the ideas came from | [Design background](DESIGN_BACKGROUND.md) |
| Avoid our mistakes in your own project | [Lessons learned](LESSONS_LEARNED.md) |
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

A scheduled task runs on the 2nd, 5th, 8th and so on up to the 29th of each month, which is every three days with a gap of up to four days at the end of a month. The first run is 26 December 2026. Each run:

1. Follows [documentation maintenance](../../DOCUMENTATION_MAINTENANCE.md), and reads the threads, pull requests and commits since the last entry in the log below.
2. Adds new lessons with the next free number, updates issues and recommendations that changed, and adds history. Numbers are never reused.
3. Opens one documentation pull request, only when there is something new.
4. Shares what is useful to them with the Complicated Storefront team, also by pull request.

This repository is public. Leave out server addresses, credentials, personal names (write "the owner"), private business material and working details of any open security gap.

## Update log

| Date (UTC) | Covers | What was added |
| --- | --- | --- |
| 2026-12-23 | 12 November to 23 December 2026, PRs 1 to 65 (65 only as opened) | First version |
| 2026-12-24 | The repository at `7c3330a`, all branches, and the owner's local project folder | Knowledge index, upkeep rules, architecture, database, API, integrations, development, testing, operations, security, standards and risks; L-027, L-079; KI-23 to KI-27; R-16 to R-19. Then overview, roadmap, glossary, design background, knowledge for other teams, and the ten main lessons in seven parts |
