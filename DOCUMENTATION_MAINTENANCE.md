# Documentation maintenance

The owner's standing rule since 24 December 2026: this project's knowledge is kept complete, true and in step with the code, continuously and not as a one-off exercise. This page says how. The way in is the [knowledge index](PROJECT_KNOWLEDGE_INDEX.md).

## The rules

1. **Same pull request.** A change to behaviour, setup, data or operations changes its page too.
2. **One home for each fact.** Link to it; do not copy it. If two pages disagree, the source of truth below wins and the other is fixed.
3. **Everything is reachable** from the knowledge index.
4. **Say how you know.** Use the labels below for anything that could be doubted.
5. **Nothing private.** The repository is public: no credentials, server addresses, personal names, business figures or details of open security gaps.
6. **Never invent.** Write "UNKNOWN" and who could answer.
7. **No empty pages.** Create a page when there is something true to put in it.
8. **Keep history.** Decisions, lessons and issues are added to or marked as replaced. Their numbers are never reused.

## Three sources of truth

Since 31 December the owner asks for three kinds of truth, kept apart and compared: what the business wants ([requirements](docs/project/REQUIREMENTS.md), [workflows](docs/project/WORKFLOWS.md)), what the code does (the architecture pages and tests), and why ([decision register](docs/handoff/DECISION_REGISTER.md)). [`CLAUDE.md`](CLAUDE.md#when-sources-disagree) gives the order in which they win.

- A code change never rewrites a requirement or a workflow. A difference goes into the [matrix](docs/project/TRACEABILITY.md) and [reconciliation](docs/project/RECONCILIATION.md).
- Only the owner's decision changes a requirement, and the register names it.
- A proposal stays under "Proposed" until the owner says yes.

## Labels

| Label | Use when |
| --- | --- |
| VERIFIED | Checked in code, a test, a run or a record. Say when and at which commit |
| HISTORICAL | True then, kept for the reason, not a description of today |
| INFERRED | Our reading of the evidence. Older pages say "Conclusion" |
| RECOMMENDED | A proposal nobody has agreed to yet |
| UNKNOWN | Not established |

A page without labels states facts about the code at the date it gives.

## What to update

| When this changes | Update |
| --- | --- |
| A route | [API](docs/architecture/API.md) · checked by CI |
| A table or migration | [Database](docs/architecture/DATABASE.md) · checked by CI |
| A setting | [Development guide](docs/engineering/DEVELOPMENT.md#settings), `.env.example`, compose files · checked by CI |
| A module, data flow or main technology | [Architecture](docs/architecture/ARCHITECTURE.md) |
| An outside service | [Integrations](docs/architecture/INTEGRATIONS.md), [security and privacy](docs/security/SECURITY_AND_PRIVACY.md) |
| Permission, sign-in or personal data | [Security and privacy](docs/security/SECURITY_AND_PRIVACY.md), [API](docs/architecture/API.md#roles) |
| Setup, commands or dependencies | [Development guide](docs/engineering/DEVELOPMENT.md) |
| A test suite | [Testing](docs/engineering/TESTING.md) |
| Delivery, servers, backup, alarms | [Operations](docs/operations/OPERATIONS.md) and the server's own README |
| What a person can do in the app | [Implementation status](docs/handoff/IMPLEMENTATION_STATUS.md), [changelog](CHANGELOG.md) |
| The owner decided something | [Decision log](docs/handoff/DECISIONS_LOG.md), dated, a line in the [register](docs/handoff/DECISION_REGISTER.md), and the [requirement](docs/project/REQUIREMENTS.md) it changes |
| A requirement is met, or no longer met | [Traceability matrix](docs/project/TRACEABILITY.md) · that each has a row is checked by CI |
| Code and requirement disagree | [Reconciliation](docs/project/RECONCILIATION.md), as a `G-` line |
| A technical choice with alternatives | [Technical decisions](docs/knowledge/TECHNICAL_DECISIONS.md) |
| Work was finished or found | [Queue](docs/handoff/QUEUE.md) |
| A fault or debt was found or fixed | [Known issues](docs/knowledge/KNOWN_ISSUES_AND_TECHNICAL_DEBT.md) |
| Something surprised you, technical or not | [Lessons learned](docs/knowledge/LESSONS_LEARNED.md). If it could cost another team money, data or a day, tell them the same day on the [shared page](https://github.com/WB-DevWorld/POII/issues/446) |
| A page was added, moved or removed | [Knowledge index](PROJECT_KNOWLEDGE_INDEX.md) · checked by CI |

## What CI checks

[`docs-check.mjs`](deploy/scripts/docs-check.mjs) runs with the delivery tests and fails a pull request when:

- a link to a file or heading in this repository is broken;
- a page cannot be reached from the knowledge index;
- a route, table or setting is missing from its page, or a listed route no longer exists;
- a requirement has no row in the traceability matrix, or a row has no requirement;
- a document holds a private key, a known kind of access token, a personal email address, a public server address or a path on someone's computer.

Run it with `node deploy/scripts/docs-check.mjs`. It cannot tell whether a sentence is true, whether a name is private or whether a lesson is missing. Those need a reader.

## Rhythm

| When | Who | What |
| --- | --- | --- |
| Every pull request | Its author | The table above, and quality gate line Q10 |
| Every day | A scheduled task | New lessons, issues, history and decisions since the last entry in the [update log](docs/knowledge/README.md#update-log). What [other teams](docs/knowledge/LESSONS_FROM_OTHER_TEAMS.md) published, and what they should hear from us |
| Every week, on Sunday | A scheduled task | [Reconciliation](docs/project/RECONCILIATION.md#how-a-review-goes): what changed against requirements and decisions, open questions, and three rows of the matrix opened again |
| Hourly until the launch | The launch work | [Launch status](docs/handoff/LAUNCH-STATUS.md) only. No other page repeats it |
| Every release | Who releases | [Changelog](CHANGELOG.md), [operations](docs/operations/OPERATIONS.md) |
| Every three months, or after a big change | A person or agent who did not write the pages | Follow the setup guide from nothing, read the index end to end, review the [standards assessment](docs/standards/STANDARDS_ASSESSMENT.md) and [risks](docs/project/RISKS_AND_MITIGATIONS.md) |

## Writing a lesson

A small lesson needs the task, what happened and what to do instead. A significant one, which cost a day or could have hurt someone, needs seven parts: **context, challenge, root cause** (or "not established"), **action, outcome, what we learned, recommendation**. Take the next free number in its group, and link the evidence.

## The copy on the owner's computer

GitHub is the master. The project folder on the owner's computer holds a normal clone of this repository, brought up to date from GitHub and never edited as a second version, together with private material that must not be published. A page there named `START-HERE` explains the folder.

When you work in that folder: fetch before you read, never overwrite a file that differs before saving a copy, and never move private material into this repository.
