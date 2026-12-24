# Standards assessment

Which outside standards matter to Tool Tracker, how far the project follows them, and what to do next. First assessed 2026-12-24 at `7c3330a`, by reading the repository, not by an audit.

**Nothing here is a certificate or a claim of compliance.** Nobody independent has assessed this project. "Largely" means that most of what applies is visible in the code or records.

| Standard or practice | How far | Priority of what is missing |
| --- | --- | --- |
| [OWASP Top 10 and ASVS](#owasp-top-10-and-asvs) | Partly | High |
| [Data protection](#data-protection) | Partly | High, before the public is invited |
| [WCAG 2.2 AA](#wcag-22-aa) | Partly | High |
| [Continuous integration and DevSecOps](#continuous-integration-devsecops-and-secure-development) | Largely | Medium |
| [GitHub practices](#github-practices) | Partly | Medium |
| [Twelve-Factor App](#twelve-factor-app) | Largely | Medium |
| [Infrastructure as code](#infrastructure-as-code) | Partly | Medium |
| [ISO/IEC 25010, product quality](#isoiec-25010-product-quality) | Partly | Medium |
| [SOLID, DRY and KISS](#solid-dry-and-kiss) | Partly | Medium |
| [Semantic Versioning](#semantic-versioning) | Partly | Low |
| [ISO/IEC 27001](#isoiec-27001) | Not pursued | Low for now |
| [ISO/IEC/IEEE 12207](#isoiecieee-12207) | Informally | Low |
| [Conventional Commits](#conventional-commits) | Not used, on purpose | None |

`KI-` numbers are [known issues](../knowledge/KNOWN_ISSUES_AND_TECHNICAL_DEBT.md); `R-` numbers are [recommendations](../knowledge/RECOMMENDATIONS.md).

## OWASP Top 10 and ASVS

**Why it applies:** a web application with accounts, teams and money records. ASVS is the checklist to use for a proper review; level 1 now, level 2 before outside organisations hold sensitive data.

**Evidence:** permissions decided on the server with tests for refusals; input validated and unknown fields refused; database access through Prisma; hashed passwords; limited sign-in attempts; origin checks; security headers; private database network; dependency and secret scans required to merge ([security](../security/SECURITY_AND_PRIVACY.md)).

**Gaps:** workspace separation has no second line of defence (KI-07); no central logs or alarms (KI-26); no independent test; ASVS has not been gone through item by item. Details of further hardening are with the owner.

**Improve:** test every route with a second workspace (R-07); go through ASVS level 1; add alarms. **Priority: high.**

## Data protection

**Why it applies:** it holds names, emails, work history and whatever people type. The first users are expected in Ghana, so the Data Protection Act, 2012 (Act 843) is the likely law, and the GDPR if people in the EU use it. INFERRED: a lawyer should confirm which apply.

**Evidence:** little is collected; no analytics; data stays in one database; each service receives only what it needs; a workspace can be exported.

**Gaps:** only a short privacy note, no retention period, no account deletion in the app (KI-27), no written procedure for a breach beyond [operations](../operations/OPERATIONS.md#when-something-is-wrong), no registration or legal review known.

**Improve:** the owner decides retention and approves a notice; then build deletion. **Priority: high, before the public is invited.**

## WCAG 2.2 AA

**Why it applies:** it is the target the owner adopted ([quality standard](../quality/README.md)).

**Evidence:** automated axe checks on the main screens in CI; focus returns when a dialog closes; keyboard and contrast are part of the quality gate.

**Gaps:** no screen reader or zoom pass on real devices (EA-008); not every screen is checked. Automated checks find only some of the problems.

**Improve:** one recorded manual pass over the core journeys, then fix what it finds. **Priority: high.**

## Continuous integration, DevSecOps and secure development

**Why it applies:** several people and agents change the code each day.

**Evidence:** three required checks, no exceptions for administrators, pinned Actions and images, scans of dependencies, images and secrets, a quality gate in every pull request, staging that deploys and returns by itself, lessons fed back into the process.

**Gaps:** no required second reader (R-09); the quality gate is advice (KI-10); no threat model; no code scanning for insecure patterns; coverage not measured; long CI for small changes (KI-14).

**Improve:** a one-page threat model; a code scanner such as CodeQL, which is free for public repositories; R-08 and R-09. **Priority: medium.**

## GitHub practices

**Evidence:** protected branches, pull request template, Dependabot, README, changelog, contribution and security pages.

**Gaps:** no licence, so nobody may legally reuse this public code (KI-24); no repository description; no private way to report a weakness on GitHub; no code owners; about 85 branches (KI-15).

**Improve:** the owner chooses a licence, or makes the repository private; switch on private vulnerability reporting. **Priority: medium.**

## Twelve-Factor App

**Why it applies:** a service run in containers and configured per environment.

| Followed | Partly | Not |
| --- | --- | --- |
| One codebase, declared dependencies, settings in the environment, database as an attached service, separate build and run, port binding, clean shutdown, logs to output | Processes keep counters and timers in memory, so only one copy can run (KI-05). Staging and production use the same stack, but servers build their own images instead of moving one image along | One-off admin tasks have no documented way to run beyond migrations |

**Improve:** move counters to the database before a second copy (R-14). **Priority: medium.**

## Infrastructure as code

**Evidence:** compose files, deploy scripts and timers are in the repository, tested and rehearsed.

**Gaps:** the servers themselves, their proxy, firewall and DNS are set by hand and not described here.

**Improve:** write down what a new server needs, then rehearse building one. **Priority: medium.**

## ISO/IEC 25010, product quality

**Why it applies:** a useful list of what "good" includes.

| Quality | State | Evidence or gap |
| --- | --- | --- |
| Functional suitability | Good | Owner rules tested; some features off |
| Performance | Unknown | Budgets set, never measured with real use or load; everything loads at the start (KI-04) |
| Compatibility | Partly | Chrome tested; Safari and Firefox not |
| Usability and accessibility | Partly | First-visit check done; no real newcomer watched |
| Reliability | Partly | Safe repeats and conflicts handled; no uptime record |
| Security | Partly | See above |
| Maintainability | Partly | Clear modules; six very large files (KI-20); duplicate rules (KI-08) |
| Portability | Good | Containers; runs locally |
| Safety | Not applicable | Cannot harm people physically |

**Priority: medium.** Measure speed on staging first.

## SOLID, DRY and KISS

**Evidence:** one module, one responsibility, enforced by a check; the storage seam lets two stores serve the same screens; one API instead of many services.

**Gaps:** billing and visibility rules are written twice (KI-08); very large files (KI-20); two frontends and two API versions (KI-17).

**Improve:** R-05, R-06. **Priority: medium.**

## Semantic Versioning

**Why it applies:** releases need names people can compare.

**Evidence:** tags v0.1.0 to v0.1.4 and a changelog. **Gaps:** the tracker calls itself 0.3.0, the root package 0.1.4, and staging is named by commit.

**Improve:** give the production launch one version, a tag and a changelog section. **Priority: low.**

## ISO/IEC 27001

**Why it might apply:** it certifies how an *organisation* manages information security, not an application. Customers may ask one day.

**State:** not pursued. Some useful pieces exist: change control, a decision record, backups by design. There is no asset register, access review, supplier review or formal risk process beyond [risks](../project/RISKS_AND_MITIGATIONS.md).

**Priority: low** until a customer or the owner needs it.

## ISO/IEC/IEEE 12207

**Why it applies:** it names the processes of a software's life. Useful as a checklist, too heavy to adopt.

**State:** requirements, design, build, test, delivery and maintenance all have a written place. **Gaps:** no formal acceptance by users; retirement of the first app is undecided (R-06).

**Priority: low.**

## Conventional Commits

Not used. Commit messages are one plain sentence, which reads well and suits squashed pull requests. The standard mainly helps to generate versions and changelogs automatically. Adopt it only if that is wanted.
