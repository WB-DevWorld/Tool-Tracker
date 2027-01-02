# Project knowledge index

The way in to everything Tool Tracker has written down: what it is, how it works, why it is that way, what went wrong and what we learned. Every decision, procedure, discovery and lesson can be reached from here.

This is a living index. The rules that keep it true are in [documentation maintenance](DOCUMENTATION_MAINTENANCE.md), and CI fails when a page cannot be reached from here. Labels such as VERIFIED and HISTORICAL are [explained there](DOCUMENTATION_MAINTENANCE.md#labels).

## I want to

| Question | Go to |
| --- | --- |
| Understand the product in two minutes | [README](README.md) |
| Know what is live and what blocks the launch | [Launch status](docs/handoff/LAUNCH-STATUS.md) |
| Run it on my computer | [Development guide](docs/engineering/DEVELOPMENT.md) |
| Know what the business wants, and whether we do it | [Requirements](docs/project/REQUIREMENTS.md), [traceability matrix](docs/project/TRACEABILITY.md) |
| Know where intention, code and decisions disagree | [Reconciliation](docs/project/RECONCILIATION.md) |
| Change something | [Contributing](CONTRIBUTING.md) |
| Continue as an AI agent | [`CLAUDE.md`](CLAUDE.md), [Working agreement](AGENTS.md), [agent guide](docs/knowledge/AI_AGENT_GUIDE.md) |
| Fix a broken server | [Operations](docs/operations/OPERATIONS.md#when-something-is-wrong) |
| Restore data | [Backup and restore](docs/BACKUP-RESTORE.md) |
| Report a weakness | [Security](SECURITY.md) |
| Learn from this project for my own | [Knowledge for other teams](docs/knowledge/TEAM_KNOWLEDGE_TRANSFER.md), [Lessons learned](docs/knowledge/LESSONS_LEARNED.md), [what we would do differently](docs/knowledge/WHAT_WE_WOULD_DO_DIFFERENTLY.md) |

## The product

| Page | Holds |
| --- | --- |
| [Overview](docs/project/OVERVIEW.md) | Vision, objectives, who it is for, scope |
| [Requirements](docs/project/REQUIREMENTS.md) | What it must do, and who said so (`BR-`). Changed only by the owner |
| [Workflows](docs/project/WORKFLOWS.md) | How work moves from start to end, who does it, exceptions (`W-`) |
| [Traceability matrix](docs/project/TRACEABILITY.md) | Each requirement against the code, with evidence |
| [Glossary](docs/project/GLOSSARY.md) | What our words and number series mean |
| [Implementation status](docs/handoff/IMPLEMENTATION_STATUS.md) | What each feature does today and how to undo it |
| [Product study](apps/tracker/docs/product.md) | HISTORICAL. Users, needs and requirements before the server existed |
| [Tracker research](apps/tracker/docs/tracker-research.md), [file research](apps/tracker/docs/drive-research.md) | HISTORICAL. Comparable products |
| [Early requirements](apps/tracker/docs/history.md) | HISTORICAL. Where the first requirements came from |
| [Design reference](apps/tracker/docs/experience.md) | How the product looks, speaks and behaves |

## How it is built

| Page | Holds |
| --- | --- |
| [Architecture](docs/architecture/ARCHITECTURE.md) | Parts, technology, data flows, rules that must hold |
| [Database](docs/architecture/DATABASE.md) | Every table, design rules, migrations |
| [API](docs/architecture/API.md) | Every route, errors, roles |
| [Integrations](docs/architecture/INTEGRATIONS.md) | Outside services and their true state |
| [AccessLobby sign-in](docs/identity/ACCESSLOBBY-SIGN-IN-PLAN.md) | Shared sign-in: plan, behaviour, registration |
| [AccessLobby organizations](docs/identity/ACCESSLOBBY-ORGANIZATIONS-PLAN.md) | Plan, not built: teams belong to organizations, how existing ones are linked |
| [Attachments](docs/ATTACHMENTS.md) | Files through DonLoft |
| [Public pages](docs/PUBLIC-PAGES.md) | Welcome and security pages, how to change their wording, and how to let search engines list them |
| [Tracker](apps/tracker/README.md), [API app](apps/api/README.md), [first app](apps/web/README.md) | Each application |

## Building and delivering

| Page | Holds |
| --- | --- |
| [Development guide](docs/engineering/DEVELOPMENT.md) | Setup, coding standards, dependencies, every setting, troubleshooting |
| [Testing](docs/engineering/TESTING.md) | Suites, last full result, what is not covered |
| [Quality standard](docs/quality/README.md) and [gate](docs/quality/QUALITY-GATE.md) | The ten questions for every change |
| [Release policy](docs/DEVELOPMENT-RELEASE-POLICY.md) | Who may merge and release what |
| [Operations](docs/operations/OPERATIONS.md) | Delivery, monitoring, routine, incidents, disaster recovery |
| [Staging server](deploy/staging-server/README.md), [production kit](deploy/production-server/README.md) | Exact steps on each server |
| [Shared servers](docs/operations/SHARED-SERVERS.md) | What the teams agreed on storage and clean-up, commands never to run, our promises with dates |
| [Storage report](deploy/storage-report/README.md) | What uses a server's disk and what a clean-up could remove. Installed on staging since 29 December |
| [Backup and restore](docs/BACKUP-RESTORE.md) | Method and restore test |
| [Handoff](docs/handoff/README.md) | Pausing, resuming, running a tested copy privately |
| [CI/CD architecture](docs/CI-CD-ARCHITECTURE.md), [deployment runbook](docs/DEPLOYMENT-RUNBOOK.md), [Dokploy setup](docs/DOKPLOY-SETUP.md) | HISTORICAL. The first app's release path |

## Safety and standards

| Page | Holds |
| --- | --- |
| [Security and privacy](docs/security/SECURITY_AND_PRIVACY.md) | Protection, personal data, known gaps |
| [Standards assessment](docs/standards/STANDARDS_ASSESSMENT.md) | Thirteen standards, evidence, gaps, priorities |
| [Risks](docs/project/RISKS_AND_MITIGATIONS.md) | What could go wrong |

## Plans and state

| Page | Holds |
| --- | --- |
| [Launch status](docs/handoff/LAUNCH-STATUS.md) | Today's state. The only place for it |
| [Reconciliation](docs/project/RECONCILIATION.md) | Gaps by priority (`G-`), what was inspected and what was not, review log |
| [Roadmap](docs/project/ROADMAP.md) | Stages and what each waits for |
| [Queue](docs/handoff/QUEUE.md) | What to do next |
| [Recommendations](docs/knowledge/RECOMMENDATIONS.md) | What we suggest and who decides (`R-`) |
| [Known issues and technical debt](docs/knowledge/KNOWN_ISSUES_AND_TECHNICAL_DEBT.md) | What is wrong or weak (`KI-`) |
| [Experience audit](docs/quality/EXPERIENCE-AUDIT.md), [first-visit check](docs/quality/FIRST-VISIT-CHECK.md) | What people run into (`EA-`) |
| [Changelog](CHANGELOG.md) | What changed for users |

## Decisions

| Page | Holds |
| --- | --- |
| [Decision register](docs/handoff/DECISION_REGISTER.md) | Every owner decision with its state (`D-`), proposals and open questions (`Q-`) |
| [Decision log](docs/handoff/DECISIONS_LOG.md) | What the owner decided, by date |
| [Technical decisions](docs/knowledge/TECHNICAL_DECISIONS.md) | Choices, alternatives, when to reconsider (`TD-`) |
| [November decisions](docs/DECISIONS.md) | HISTORICAL. Release and hosting of the first app |
| [Frontend review decisions](apps/tracker/docs/handoff/DECISIONS_LOG.md) | HISTORICAL. Choices made in v0.1 to v0.3 |

## Knowledge

| Page | Holds |
| --- | --- |
| [Knowledge base](docs/knowledge/README.md) | How it was made, what was reviewed, update log |
| [Lessons learned](docs/knowledge/LESSONS_LEARNED.md) | What happened, and what to do instead (`L-`). The ten most important in full |
| [Knowledge for other teams](docs/knowledge/TEAM_KNOWLEDGE_TRANSFER.md) | What to copy, avoid and prepare. Universal or only ours |
| [Lessons from other teams](docs/knowledge/LESSONS_FROM_OTHER_TEAMS.md) | What we took over, already had or still have to do, and where all teams share |
| [Design background](docs/knowledge/DESIGN_BACKGROUND.md) | HISTORICAL. Where the main ideas came from |
| [Project history](docs/knowledge/PROJECT_HISTORY.md) | What was built, in order, and why |
| [Retrospective](docs/knowledge/PROJECT_RETROSPECTIVE.md) | How well each area went |
| [What we would do differently](docs/knowledge/WHAT_WE_WOULD_DO_DIFFERENTLY.md) | Starting again tomorrow |

## The frontend review archive

HISTORICAL documents that came with v0.3. The code has moved on; read them for reasons, not for facts about today.

[Handoff](apps/tracker/docs/handoff/README.md) · [status then](apps/tracker/docs/handoff/IMPLEMENTATION_STATUS.md) · [v0.3 guide](apps/tracker/docs/review-v03.md) · [v0.2 guide](apps/tracker/docs/review-v02.md) · [v0.1 audit](apps/tracker/docs/audit-v01.md) · [engineering design](apps/tracker/docs/engineering.md) · [ecosystem map](apps/tracker/docs/ecosystem.md) · [sample media](apps/tracker/ASSETS.md) · [brand credits](apps/tracker/BRANDS.md)

## Small files that direct work

[Working agreement](AGENTS.md) · [API agent rules](apps/api/AGENTS.md) · [first app agent rules](apps/web/AGENTS.md) · [current state pointer](CURRENT-STATE.md) · [pull request template](.github/pull_request_template.md)

## Where a usual document name lives here

For someone looking for a page by its common name. One fact has one home, so several names share a page.

| Looking for | It is in |
| --- | --- |
| PROJECT_OVERVIEW, VISION_AND_OBJECTIVES, SCOPE | [Overview](docs/project/OVERVIEW.md) |
| STATUS | [Launch status](docs/handoff/LAUNCH-STATUS.md), [implementation status](docs/handoff/IMPLEMENTATION_STATUS.md) |
| HISTORY | [Project history](docs/knowledge/PROJECT_HISTORY.md) |
| SYSTEM_DESIGN, DATA_FLOWS, TECH_STACK | [Architecture](docs/architecture/ARCHITECTURE.md) |
| DATABASE_DESIGN | [Database](docs/architecture/DATABASE.md) |
| API_DOCUMENTATION | [API](docs/architecture/API.md) |
| ARCHITECTURAL_DECISIONS, KEY_DECISIONS | [Technical decisions](docs/knowledge/TECHNICAL_DECISIONS.md), [decision log](docs/handoff/DECISIONS_LOG.md) |
| CODING_STANDARDS, DEPENDENCY_MANAGEMENT, TROUBLESHOOTING | [Development guide](docs/engineering/DEVELOPMENT.md) |
| TESTING_STRATEGY | [Testing](docs/engineering/TESTING.md) |
| BUILD_AND_DEPLOYMENT, CI_CD, OPERATIONS_GUIDE, MONITORING_AND_LOGGING, INCIDENT_RESPONSE, DISASTER_RECOVERY | [Operations](docs/operations/OPERATIONS.md) |
| BACKUP_AND_RECOVERY | [Backup and restore](docs/BACKUP-RESTORE.md) |
| BACKLOG | [Queue](docs/handoff/QUEUE.md) |
| KNOWN_ISSUES, TECHNICAL_DEBT | [Known issues and technical debt](docs/knowledge/KNOWN_ISSUES_AND_TECHNICAL_DEBT.md) |
| FUTURE_RECOMMENDATIONS | [Recommendations](docs/knowledge/RECOMMENDATIONS.md) |
| BEST_PRACTICES, REUSABLE_PATTERNS | [Knowledge for other teams](docs/knowledge/TEAM_KNOWLEDGE_TRANSFER.md) |
| REFERENCES | Each page links its own sources. Standards are named in the [assessment](docs/standards/STANDARDS_ASSESSMENT.md) |
| RELEASE_NOTES | [Changelog](CHANGELOG.md). Nothing has been released to users under a version since v0.1.4 |
| 00-START-HERE, CLAUDE | [`CLAUDE.md`](CLAUDE.md), then this index |
| PROJECT_INVENTORY, PROJECT_AUDIT_STATUS, GAP_ANALYSIS | [Reconciliation](docs/project/RECONCILIATION.md) |
| DECISION_REGISTER, OPEN_QUESTIONS | [Decision register](docs/handoff/DECISION_REGISTER.md) |
| HISTORICAL_CONTEXT_AND_REQUIREMENTS | [Requirements](docs/project/REQUIREMENTS.md), [early requirements](apps/tracker/docs/history.md), [project history](docs/knowledge/PROJECT_HISTORY.md) |
| REQUIREMENTS_TRACEABILITY | [Traceability matrix](docs/project/TRACEABILITY.md) |
| END_TO_END_WORKFLOWS, RESPONSIBILITY_MATRIX | [Workflows](docs/project/WORKFLOWS.md), [roles](docs/architecture/API.md#roles) |
| DATA_OWNERSHIP, SOURCE_OF_TRUTH, INTEGRATION_REGISTER | [Integrations](docs/architecture/INTEGRATIONS.md) |
| SECURITY_REVIEW, TECHNICAL_AUDIT | [Security and privacy](docs/security/SECURITY_AND_PRIVACY.md), [known issues](docs/knowledge/KNOWN_ISSUES_AND_TECHNICAL_DEBT.md), [reconciliation](docs/project/RECONCILIATION.md) |
| BUSINESS_ECOSYSTEM, COMPANY_AND_ENTITY_REGISTER, STOREFRONT_REGISTER, BUSINESS_RELATIONSHIP_MAP | Private, in the owner's project files. The public part is [who owns which fact](docs/architecture/INTEGRATIONS.md#who-owns-which-fact) |
