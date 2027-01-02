# Decision register

Every decision that shapes the product, with a lasting number and its state today. The [decision log](DECISIONS_LOG.md) tells the story by date; this page answers "does it still hold, and is it done?" Technical choices have their own page ([`TD-`](../knowledge/TECHNICAL_DECISIONS.md)).

Compiled on 2026-12-31 from the owner's messages of 17 to 31 December, the log and the imported papers. Messages are quoted by date because the project chat is private. Nothing from before 16 December was seen first-hand.

**State:** *Active* holds today. *Replaced* names its successor. *Done* was a one-time instruction. **Built** speaks of code; for what is proven see the [matrix](../project/TRACEABILITY.md).

## Decided by the owner

| No. | Date | Decision | Why | State | Carried out |
| --- | --- | --- | --- | --- | --- |
| D-01 | 16 Dec | Tools, subscriptions and configurable records. DonLoft handles files | An earlier brief described a cloud drive | Active | Built |
| D-02 | 15 Dec | This repository is the project's home. Imported history stays intact | Move from the original team's repository | Active | Done |
| D-03 | 15 Dec | One API divided into modules, small complete steps | Work must be able to stop and resume | Active | Checked by CI |
| D-04 | 17 Dec | The v0.3 frontend is the product. It replaces the first app piece by piece | The owner reviewed and preferred it | Active | Built. The first app is still there |
| D-05 | 17 Dec | Routine work may be merged after its checks. Important matters go to the owner | The owner wants only decisions, not steps | Active, widened by D-20 | In use |
| D-06 | 17 Dec | Every page and feature must work for real users | v0.3 was a demonstration | Active | Built, see the matrix |
| D-07 | 17 Dec | Continuous delivery. Every merged state is usable if work pauses | Protection against interruption | Active | Automatic to staging |
| D-08 | 17 Dec | Staff may log follow-ups on an approved record; approved fields stay locked; a supervisor reopens with a reason | Work goes on after approval | Active | Built |
| D-09 | 17 Dec | Only a collection's owner edits or deletes. Switches let others add, and let anyone comment | Any signed-in person could edit public collections | Active | Built 24 Dec, after a first version differed (KI-01) |
| D-10 | 17 Dec | Connect each feature to proper server tables, one at a time, with team permissions on the server | Chosen over saving one whole copy ([TD-04](../knowledge/TECHNICAL_DECISIONS.md#td-04-proper-tables-not-one-saved-copy)) | Active | Built |
| D-11 | 17 Dec | Don't hide file storage or email. The owner arranges those accounts | They are part of the product | Active | Email: yes. Files: yes, since PR 137 |
| D-12 | 17 Dec | Reminders in the app and optional email: at most 5 before and 3 after, per reminder, with account defaults | People differ in how much they want | Active | Built. Email waits for an account |
| D-13 | 21 Dec | Keep our own accounts and plan the move to AccessLobby | Work while the shared service matured | Replaced by D-18 | |
| D-14 | 21 Dec | Staging deploys by itself after CI. Production needs the owner's approval | Speed where it is safe | Active | In use |
| D-15 | 21 Dec | Adopt the quality standard. Publish only a public-safe summary | One standard across products | Active | In use |
| D-16 | 23 Dec | Share lessons with other teams. Since 25 Dec continuously, not every three days | Teams repeated each other's mistakes | Active | Daily review |
| D-17 | 23 Dec | Launch on the production server, once an address and off-server backup exist | Safe start | Active. The choice of server was reopened on 28 Dec (Q-01) | Not installed |
| D-18 | 23 Dec | "This project should use AccessLobby" | Our own password reset was missing | Active | On staging |
| D-19 | 23 Dec | Useful AI, starting with Fill from text, under fixed rules. On 24 Dec: a key with a spending limit, and up to 30 days of keeping by the provider, staging first | Less typing without invented facts | Active | Built, off |
| D-20 | 24 Dec | Build, merge and deploy whatever does not need the owner. Merge each piece when ready | Speed | Active. Not an approval for production | In use |
| D-21 | 24 Dec | One complete, evidence-based body of knowledge, kept current for good | Knowledge was scattered | Active, extended by D-32 | In use |
| D-22 | 24 Dec | Merge all waiting pull requests within two windows of eight hours | Clear the queue | Done | |
| D-23 | 24 Dec | The live site shows in AccessLobby's list, and AccessLobby is its only sign-in | One account across products | Active | Prepared, off until the install |
| D-24 | 25 Dec | Audit first, then a roadmap, then changes in phases the owner approves | Improve on evidence | Active. D-27 started the first phase | First phase built |
| D-25 | 24 Dec | Nothing is cleaned from a shared server before a report shows what would go, under eight safety points | Other teams' data is there too | Active | [Report](../../deploy/storage-report/README.md) installed on staging on 29 December |
| D-26 | 24 Dec | A finished piece is recorded on GitHub and in the owner's local folder | Neither may fall behind | Active | Local copy every 15 minutes |
| D-27 | 28 Dec | January 2027 is the firm launch month for all projects. Replaces 26 December | First date passed without the install | Active | Waits on Q-01 |
| D-28 | 29 Dec | The words of the welcome and security pages. Not search engines, prices or legal texts | Say only what is true | Active | Built, on staging's branch |
| D-29 | 29 Dec | Account deletion: 30 days, then removal; teams keep the work without the name | People's rights, teams' records | Active | Built |
| D-30 | 31 Dec | Learn from a sister product's test with staff | Same mistakes are likely here | Done | PR 132 |
| D-31 | 31 Dec | Aim for the speed another team set: 2.5 seconds a page, about 1 second an action, tested with several visitors | Slow pages lose people | Active. Passed on by the owner | Being measured |
| D-32 | 31 Dec | Keep three sources of truth and reconcile them continuously. `CLAUDE.md` is the way in. New architecture waits for the owner's approval | An audit must not have to be repeated | Active | [Reconciliation](../project/RECONCILIATION.md) |
| D-33 | 1 Jan | One way for all projects to take safe software updates automatically and on a schedule. Each project keeps its own rules and releases | One shared capability, with an overview of all projects | Active. The shared design is a proposal, not approved | Not started here, on purpose |
| D-34 | 2 Jan | Tool Tracker's teams use AccessLobby organizations, once its live sign-in works. In every app, an account that is neither a person nor an AI is an AccessLobby organization | One place for companies and groups, as there is one for people | Active | [Planned](../identity/ACCESSLOBBY-ORGANIZATIONS-PLAN.md), not built |

## Proposed, not approved

| No. | Proposal | Where it stands |
| --- | --- | --- |
| PR-01 | Aim at one audience, small organisations of 3 to 50 people | Audit of 25 Dec. Owner has not decided |
| PR-02 | Later phases of the audit's roadmap | Need the owner's approval, phase by phase |
| PR-03 | Remove the first app and its API | Needs a decision on its data first ([R-06](../knowledge/RECOMMENDATIONS.md)) |
| PR-04 | Offer the shops' teams a register of what they pay for and when it renews | Offered on 25 Dec, unanswered |

## Open questions

| No. | Question | Who | What waits for it |
| --- | --- | --- | --- |
| Q-01 | Which server does the live site get, and with which backup? | Owner | The live site |
| Q-02 | Who are the first customers, and is the group itself the first? | Owner | Wording, prices, order of work |
| Q-03 | Terms of use, privacy notice and how long data is kept | Owner, with legal advice | Opening to the public |
| Q-04 | Which email account sends reminders? | Owner | Reminder emails |
| Q-05 | May a supervisor approve a record they submitted themselves? Today they may | Owner | Nothing blocked |
| Q-06 | What happens to data in the first app and in the older installation? | Owner | Removing old parts |
| Q-07 | Should file storage be announced on screen before it works, or stay unseen? D-11 says it should not be hidden | Closed on 1 January 2027: D-11 already answers it. PR 137 announces it | Nothing |
| Q-08 | A licence, or a private repository? | Owner | Reuse by others |
| Q-09 | Must everybody in a team also belong to its AccessLobby organization? We recommend yes | Owner | Stage 3 of the [organizations plan](../identity/ACCESSLOBBY-ORGANIZATIONS-PLAN.md#stages) |
| Q-10 | May a person share several AccessLobby organizations with one app? Today it is one | Owner of AccessLobby | The same stage, for people in several teams |

## Keeping this page

Add a line in the same pull request that carries the decision into the [log](DECISIONS_LOG.md). Never delete or renumber: mark it *Replaced by* and name the successor. A suggestion by Claude or a team goes under "Proposed" until the owner says yes.
