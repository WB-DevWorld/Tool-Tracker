# Reconciliation

Where the [requirements](REQUIREMENTS.md), the code and the [decisions](../handoff/DECISION_REGISTER.md) disagree, what has been inspected, and what has not. This page is what makes a full audit unnecessary next time: each review starts from the last line of the [log](#log) and looks only at what changed.

## Gaps

`G-` numbers are never reused. A gap that already has a `KI-`, `R-` or `EA-` number is only pointed to here. Security gaps are named by effect only; the owner has the details.

### Critical and high

| No. | Gap | Evidence | For the business | For the system | Depends on | Do this | Effort | Owner's yes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| G-01 **Critical** | The live site is not installed (BR-21) | [Launch status](../handoff/LAUNCH-STATUS.md) | Nobody can use the product; the January date is at risk | Real domain, certificate and backup unproven (KI-03) | Q-01 | Decide the server, install, then restore a backup once | A day | Yes |
| G-03 **High** | Email, files and AI have never met the real services | BR-10, BR-15, BR-18; KI-02 | People can't be reminded by email or keep a receipt | Faults that a stand-in can't show | Accounts from the owner; approval in AccessLobby for files | Try each on staging, one at a time (R-02) | Hours each | For accounts |
| G-05 **High** | First customers are not chosen, and nobody outside the team uses the product | PR-01, Q-02 | Words, price and order of work are guesses | Work may go where nobody needs it | G-01 | Choose one group and watch ten of them | A decision, then weeks | Yes |
| G-06 **High** | No approved terms, privacy notice or retention period | Q-03 | Must be settled before the public signs up | Retention rules can't be built | Legal advice | Approve the drafts after advice | Outside us | Yes |

### Medium

| No. | Gap | Evidence | For the business | For the system | Depends on | Do this | Effort | Owner's yes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| G-04 | Speed is measured on a local copy only, not on a real server or phone | BR-22, [measurements](../quality/README.md) | Slow pages lose people | The limit of the live server is unknown | The live server | Measure pages and saving there before the first users, then compare with the target | Half a day | No |
| G-07 | Money and visibility rules are written twice | KI-08, R-05 | Screen and server could disagree about a bill | Every rule change is made twice | None | One table of examples run against both | Small, then medium | No |
| G-08 | Some experience findings are open, or were not fully rechecked on staging | [Audit](../quality/EXPERIENCE-AUDIT.md). In part: EA-001, EA-019, EA-037. Not tried: EA-021, EA-022. Open: EA-005, EA-006, EA-007, EA-008 | Mostly words that confuse at rare moments | The list says which part was not tried | An AccessLobby account for tests; EA-005 needs file storage and EA-008 is G-16 | Correct EA-006 and the rest of EA-037, then look at the others when the live site is installed | A day | No |
| G-13 | A merge can pass over the quality gate | KI-10, R-09 | The agreed standard is only advice | | Branch rules | Make it a required check | Minutes | Yes |
| G-14 | The first app is still built, tested and kept safe | KI-17 to KI-19 | Time spent on something nobody uses | Two of everything | Q-06 | Decide on its data, then remove it | Medium | Yes |
| G-16 | No check with a screen reader, a real phone, Safari or Firefox | BR-14, EA-008 | Some people may be shut out | | Devices | One recorded pass, and a second browser in CI (R-21) | A day | No |
| G-17 | Nobody is told of a fault that is not an outage | KI-26 | People find it before we do | | G-01 | Count new error numbers daily and send a message | Small | No |
| G-18 | Teams are not AccessLobby organizations | BR-27, D-34 | A company is set up twice, and someone who leaves it must be removed twice | Two lists of members | G-01, answers from AccessLobby, Q-09 | Follow the [plan](../identity/ACCESSLOBBY-ORGANIZATIONS-PLAN.md) | Weeks, in stages | For production and Q-09 |

### Low

| No. | Gap | Evidence | For the business | For the system | Depends on | Do this | Effort | Owner's yes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| G-11 | A reminder email is lost, not sent later, if the app is down for all of its day or stops while sending | [`reminder-emails.service.ts`](../../apps/api/src/workspaces/reminder-emails.service.ts), read, not tried | One missed email; the app still shows it | A delivery line without a sent time stays behind | Before email is switched on | Send yesterday's if it is missing, and retry lines without a sent time | Small | No |
| G-12 | The API draft file doesn't match the API | KI-23, R-17 | None today | Misleads whoever trusts it | None | Generate it, or remove it | Medium | No |
| G-15 | A supervisor may approve their own submission | BR-09, Q-05, [`records.service.ts`](../../apps/api/src/workspaces/records.service.ts) | Weak control where money needs two people | | Q-05 | Ask; then perhaps a switch for each team | Small | Yes |

### Closed

| No. | Gap | Closed |
| --- | --- | --- |
| G-09 | Owner decisions of 17 and 24 December were in the project chat only (D-09 to D-12, D-23) | 31 December: in the [register](../handoff/DECISION_REGISTER.md) |
| G-10 | Four pages described an earlier state: current state, roadmap, implementation status, integrations | 31 December: corrected |
| G-02 | File storage was unseen while off, though the owner asked not to hide it (BR-16, D-11, Q-07) | 1 January: a Files heading says that storage isn't connected yet (PR 137), seen on staging |

## Order of work

1. **Now:** G-01, with the decision on the server.
2. **Before the public:** G-03 (email first, then files), G-11, G-06, G-17.
3. **With the first users:** G-05, G-04, G-08, G-16.
4. **Then:** G-07, G-13, G-14, G-15, G-12.

This order is RECOMMENDED. The [roadmap](ROADMAP.md) holds what was agreed.

## What is in the repository

| Folder | For the business | Technically | Reviewed on 31 December |
| --- | --- | --- | --- |
| `apps/tracker/app`, `components` | What people see | Next.js pages and screens | Files, evidence and reminder screens. The rest by their tests and the review of 24 December |
| `apps/tracker/lib` | Rules for money, dates, forms and teams | Rules without browser code, and the two stores | Feature list, reminders; the rest by tests |
| `apps/tracker/scripts` | Safe, quick delivery of pages | The page server and offline files | By tests |
| `apps/tracker/docs` | Where the first requirements came from | HISTORICAL studies | Requirements, history, ecosystem |
| `apps/api/src/workspaces` | All of the product's work and permissions | `/api/v2` | Every route; rules for access, approval, invitations, leaving, reminders |
| `apps/api/src/auth`, `accounts`, `errors` | Who gets in, who leaves, what failed | Sign-in, deletion, error log | Outside calls and their limits; the rest by tests |
| `apps/api/src/tools`, `collections`, `links` | The first app's catalogue | `/api/v1` | No. Being replaced |
| `apps/api/prisma` | What is remembered | 39 tables and their history | Workspace tables |
| `apps/web` | The first app | Next.js | No. Being replaced |
| `deploy` | Getting safely to staging and live | Scripts, two server kits, alarm, storage report | Settings of both kits; scripts by tests |
| `.github` | Nothing unsafe is merged | Checks and pull request form | Results only |
| `docs` | What we know | Pages reached from the [index](../../PROJECT_KNOWLEDGE_INDEX.md) | Requirements, decisions, status, history, issues, risks, architecture, integrations, security. The rest by link check |

## Not inspected

- The staging and live servers, their databases and settings
- The production behaviour of any outside service
- The conversations in which versions 0.1 to 0.3 were made, and discussions from before December (only their papers)
- Other teams' code. Their own documents were read, at the commits named in the owner's private register
- Every line of the code. The table above says what was read and what rests on tests

## State of the audit asked for on 31 December

| Phase | Done when | State |
| --- | --- | --- |
| 1 Inventory | Every folder has a meaning and a review state | Done, above |
| 2 Business picture | Companies, shops and relations are written down with sources | Done. Private, with the owner |
| 3 Decisions | Each has a number, state and source | Done: [register](../handoff/DECISION_REGISTER.md) |
| 4 Architecture and data ownership | Each fact has one owner | Done: [architecture](../architecture/ARCHITECTURE.md), [ownership](../architecture/INTEGRATIONS.md#who-owns-which-fact) |
| 5 Workflows | Each has stages, rules, exceptions and an end | Done: [workflows](WORKFLOWS.md) |
| 6 Audit against intention | Each requirement has a status and evidence | Done: [matrix](TRACEABILITY.md) |
| 7 Connections | Each has a sender, failure rule and owner | Done from the code: [integrations](../architecture/INTEGRATIONS.md#how-each-connection-behaves). Real services not tried |
| 8 Knowledge base | All of it is reachable from one page | Done: [index](../../PROJECT_KNOWLEDGE_INDEX.md) |
| 9 Continuity | A new session finds and keeps it | Done: [`CLAUDE.md`](../../CLAUDE.md), [rhythm](../../DOCUMENTATION_MAINTENANCE.md#rhythm) |
| 10 Gaps | Each has effects, a remedy and a priority | Done, above |
| 11 Status | This table | Living |
| 12 Report | Delivered to the owner | Private document |

**Next:** what G-08 names.

## How a review goes

1. List what changed since the last line of the log: merged pull requests, new decisions of the owner, changed connections.
2. For each: does a requirement, workflow or decision say something else? Correct the matrix, never the requirement.
3. Look at every open question and gap: answered, closed, or worse?
4. Recheck three rows of the matrix by opening the code, in turn, so that all are seen again within about two months.
5. Add a line below. Tell the owner only about a new contradiction, a decision that is needed, or a gap that became urgent.

## Log

| Date | Commit | Looked at | Found |
| --- | --- | --- | --- |
| 2026-12-31 | `e36f955` | Everything named above | G-01 to G-17; two of them closed the same day |
| 2026-12-31, evening | `e36f955` on staging | The lines of G-08, tried with invented accounts | Results stand beside each line of the audit; EA-037 to EA-039 are new |
| 2027-01-01 | `8652ec8` on staging | What the new build changed: file storage, speed, EA-037 to EA-039 | G-02, Q-07, EA-038 and EA-039 closed. BR-06, BR-09 and BR-16 are Verified, BR-22 Tested |
