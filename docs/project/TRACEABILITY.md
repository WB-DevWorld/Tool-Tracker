# Requirements traceability

Each [requirement](REQUIREMENTS.md) against what the code does. Checked on 2026-12-31 at `e36f955`, the staging branch, by reading the code and its tests. CI passed on the same content at `9a6998f` ([run](https://github.com/WB-DevWorld/Tool-Tracker/actions/runs/52992159710)). The staging and live servers were not opened for this check.

## The words

| Status | Meaning |
| --- | --- |
| Verified | Built, covered by a passing test, and seen working on staging by a person or a check |
| Tested | Built and covered by a passing test. Not confirmed on staging |
| Not proven | Built, but only ever run against a stand-in, or never measured |
| Partial | Some of it is missing |
| Different | Built otherwise than asked |
| Missing | Not built, or not there yet |
| Kept | A rule about what not to build, confirmed in the code |

"Seen on staging" comes from the [launch status](../handoff/LAUNCH-STATUS.md) and the [first-visit check](../quality/FIRST-VISIT-CHECK.md), not from a new visit. BR-06 and BR-09 were seen on staging on 31 December and BR-16 on 1 January ([audit](../quality/EXPERIENCE-AUDIT.md)).

## The matrix

| No. | What it does today | Evidence | Status | Gap |
| --- | --- | --- | --- | --- |
| BR-01 | All four kinds exist, in the personal and the team workspace | [`features.ts`](../../apps/tracker/lib/features.ts), [`subscriptions.controller.ts`](../../apps/api/src/workspaces/subscriptions.controller.ts), [`records.controller.ts`](../../apps/api/src/workspaces/records.controller.ts) | Verified | |
| BR-02 | A real-user build shows a view only when it is on one list | [`features.ts`](../../apps/tracker/lib/features.ts), `features.test.mjs` | Verified | File views stay in the demonstration only |
| BR-03 | Three roles, branches and assignees, decided on the server. Every route is tried by each kind of person | [`access.ts`](../../apps/api/src/workspaces/access.ts), [`permissions.e2e-spec.ts`](../../apps/api/test/permissions.e2e-spec.ts) | Verified | Separation between teams rests on code alone (KI-07) |
| BR-04 | Paged search; status and star are saved | [`workspaces.service.ts`](../../apps/api/src/workspaces/workspaces.service.ts), `app.e2e-spec.ts` | Verified | |
| BR-05 | As asked, and also a last day to cancel, a trial's end and automatic renewal | [`subscriptions.service.ts`](../../apps/api/src/workspaces/subscriptions.service.ts), `deadlines.test.mjs` | Tested | |
| BR-06 | Payments are only added or reversed, once each, in a numbered ledger. Nothing contacts a bank or vendor | [`payments.service.ts`](../../apps/api/src/workspaces/payments.service.ts), [`ledger.ts`](../../apps/api/src/workspaces/ledger.ts) | Verified | Reversing was not tried on staging. Browser and server each hold the billing rules (KI-08) |
| BR-07 | Totals are kept by currency. Six kinds of amount, from exact to unknown | [`overview.service.ts`](../../apps/api/src/workspaces/overview.service.ts), `overview.service.spec.ts` | Tested | |
| BR-08 | Published forms never change. Drafts may lack required fields | [`definitions.ts`](../../apps/api/src/workspaces/definitions.ts), [`records.service.ts`](../../apps/api/src/workspaces/records.service.ts) | Tested | File fields can't be added to a form in the real-user build |
| BR-09 | As asked. A submission can also be taken back until it is answered | [`records.service.ts`](../../apps/api/src/workspaces/records.service.ts), `places.test.mjs`, `staff-lessons.test.mjs` | Verified | A supervisor may approve their own submission (Q-05) |
| BR-10 | Files attach to items and payments, and follow the item's rights | [`attachments.service.ts`](../../apps/api/src/workspaces/attachments.service.ts), `attachments.e2e-spec.ts` | Not proven | Never used with the real DonLoft (KI-02). Files are not in backups |
| BR-11 | As asked, with two separate switches | [`collections.service.ts`](../../apps/api/src/workspaces/collections.service.ts), `app.e2e-spec.ts` | Verified | |
| BR-12 | A random link shows name, tool names and categories. It can be withdrawn | [`collections.service.ts`](../../apps/api/src/workspaces/collections.service.ts) | Tested | |
| BR-13 | Trash, restore, export and a workspace backup | [`backup.ts`](../../apps/tracker/lib/backup.ts), [`serverRestore.ts`](../../apps/tracker/lib/serverRestore.ts), `serverRestore.test.mjs` | Tested | Files are not in the backup, and the page says so |
| BR-14 | Browser tests on phone and desktop sizes, with accessibility checks. A failed save keeps what was typed | [`first-visit.test.mjs`](../../apps/tracker/e2e/first-visit.test.mjs) | Partial | No screen reader, real phone, Safari or Firefox (EA-008) |
| BR-15 | In the app: works. By email: the limits 5 and 3, defaults and own days are built | [`reminders.ts`](../../apps/api/src/workspaces/reminders.ts), [`reminder-emails.service.ts`](../../apps/api/src/workspaces/reminder-emails.service.ts) | Not proven | No email has ever left a real account (Q-04) |
| BR-16 | Email choices show, with a note that sending starts later. An item shows a Files heading that says storage isn't connected yet | [`ReminderEmails.tsx`](../../apps/tracker/components/ReminderEmails.tsx), [`Attachments.tsx`](../../apps/tracker/components/Attachments.tsx), `first-item.test.mjs` | Verified | |
| BR-17 | Works beside or instead of our own accounts | [`accesslobby.ts`](../../apps/api/src/auth/accesslobby.ts), `accesslobby.e2e-spec.ts`; the owner signed in on staging on 24 December | Partial | Not on a live site. The live registration waits for the install |
| BR-18 | Details without a matching quote are dropped, nothing is saved by itself, use is limited | [`drafts.ts`](../../apps/api/src/workspaces/drafts.ts), `drafts.spec.ts` | Not proven | No key yet. The live site's settings do not pass one on, on purpose |
| BR-19 | Request, notice, change of mind, removal after 30 days | [`departures.service.ts`](../../apps/api/src/workspaces/departures.service.ts), `account-deletion.e2e-spec.ts` | Tested | A restored backup could bring a removed person back (KI-28) |
| BR-20 | Both pages in the approved words. Search engines are refused | [`publicPages.ts`](../../apps/tracker/lib/publicPages.ts), `public-pages.test.mjs` | Tested | |
| BR-21 | The install package is ready and was rehearsed on a throwaway machine | [Production kit](../../deploy/production-server/README.md) | Missing | Not installed. Waits on Q-01 |
| BR-22 | One request opens a workspace. Within the targets on a local copy, for one person on a simulated phone and for 100 people at once | [`snapshot.service.ts`](../../apps/api/src/workspaces/snapshot.service.ts), [measurements](../quality/README.md) | Tested | Not measured on a real server or a real phone (G-04) |
| BR-23 | Staging deploys by itself after CI and goes back when a check fails | [`deploy.sh`](../../deploy/staging-server/deploy.sh), `migration-first.test.mjs` | Verified | |
| BR-24 | A check refuses a pull request without the ten answers | [Quality gate](../quality/QUALITY-GATE.md) | Partial | The check can be passed over when merging (KI-10) |
| BR-25 | One index, checked documents, daily and weekly reviews | [Maintenance](../../DOCUMENTATION_MAINTENANCE.md), [`docs-check.mjs`](../../deploy/scripts/docs-check.mjs) | Tested | No check can tell whether a sentence is true |
| BR-26 | No product requests, stock or shop connection in the code | [Integrations](../architecture/INTEGRATIONS.md) | Kept | |
| BR-27 | A team is Tool Tracker's own, with no link to an organization | [`members.service.ts`](../../apps/api/src/workspaces/members.service.ts), [plan](../identity/ACCESSLOBBY-ORGANIZATIONS-PLAN.md) | Missing | Waits for the live sign-in (G-18) |

A requirement without a row, or a row without a requirement, fails CI.
