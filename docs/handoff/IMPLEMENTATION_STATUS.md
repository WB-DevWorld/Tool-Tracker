# Implementation status

## Backend v2 and collections, 2026-12-17

- `/api/v2` (module `apps/api/src/workspaces`) follows `apps/tracker/docs/openapi.json`:
  - Personal workspaces are created on first use. Roles are Supervisor, Staff and Viewer.
  - Workspace tools and subscriptions use decimal money, renewal dates and anchor days.
  - Payments are append-only and corrected with reversals. Renewal confirmation advances the schedule.
  - The overview reports totals by currency, and options lists the labels already used.
- Every `/api/v2` write checks membership, needs an Idempotency-Key on create and needs If-Match on change. Errors are returned as problem+json.
- Templates and records (2026-12-21): supervisors publish templates; each version is immutable and records keep the version they were saved with. Record values are validated against that version (drafts may leave required fields empty). Every save adds a revision snapshot. Staff edit unassigned records and their own; supervisors edit any and assign work to any member who is not a viewer. When a member is removed, leaves or becomes a viewer, their open records move to a chosen member (`DELETE .../members/{id}?handTo=`) or the supervisor queue, with a handover entry (experience audit EA-001).
- Template field types (2026-12-21): the server accepts every field type the tracker's template editor offers (text, long text, email, time, phone, web address, number, money with currency, percent, date with an optional due flag, checkbox, choice, link, file, group and calculation) and the same conditions (`showWhen`) and formulas. It applies the tracker's own checks to values, drops fields that a condition hides, and works out calculations itself, so a stored total can't disagree with its inputs.
- Records in Trash, favourites and featured fields (2026-12-21): records can be starred (`PUT .../favorites`, `?favorite=true` on the list), moved to Trash and restored (`POST .../archive`, with a revision snapshot; staff only for unassigned records and their own) and then deleted for good (`DELETE .../records/{id}`). Supervisors archive or restore templates (`PUT .../templates/{id}/archived`); an archived template takes no new records. Each template version keeps the fields chosen for record cards (`featured`).
- Record follow-ups (2026-12-21): records keep their follow-up (`followUp`: due date source, repeat, reminder lead, snooze, closed), the progress kept beside an approved record (`progress`), completed rounds (`occurrences`), several departments, and the tool, subscription or record they were logged against (`related`, checked to exist in the workspace). Templates may carry a `key`, fixed at creation and unique in the workspace, so the tracker's starter templates keep the names it finds them by. A deleted item leaves `related` pointing at nothing; the tracker shows no link then.
- Tracker Records and Templates on the server (2026-12-21): real-user builds now show Records and Templates and save them through `lib/serverStore.ts`. Starter templates stay in the browser until a record uses one or it is edited, then are published with their tracker id as the key. A form changed for one record is kept as a record-only version. The template list can show archived templates (`?archived=true`). Approvals and expense payments are refused with a clear message (and payment buttons are hidden) until their APIs land.
- Not yet built:
  - record approvals, archive and favorites for records
  - collections, shares and attachments under v2
  - the tracker server store and sign-in
- Public collections (v1):
  - Only the owner edits, deletes or removes tools.
  - The owner switches decide whether others can add tools and whether readers can comment.
- Known issues still open: sign-up has no email verification or password reset, and staging has no server yet.

## Direction change, 2026-12-17

- The Tool Tracker v0.3 frontend is the product frontend. It runs entirely in the browser (IndexedDB) with sample data and simulated roles, sign-in and files. It is being brought into this repository as `apps/tracker`. See the decision log and queue.
- Known issues carried forward at the time: public collections could be edited or deleted by any signed-in user (fixed in PR #18); the tools API returned at most the 100 newest tools (paged search added in PR #20); sign-up has no email verification or password reset.
- No WB hosted environment exists yet. Staging needs a server and owner-provided credentials before deployment flags are enabled.

## WB transition, 2026-12-15

Imported main 7c0db72 and staging 3387126 shared the v0.1.4 source tree. Use the current WB heads and their Actions results to determine what passed subsequently. A source promotion is independent of a hosted release.

- Available scope covers authentication, personal tools, categories, department tags, private and public collections, and tool links. The broader records platform, billing and renewal automation remain future work.
- Current list/search coverage is bounded. Public collection permissions are broad. Do not rely on public collections for confidential records. Hold the collection-owned-tools work pending an ownership and migration decision.
- WB workflows cover source and image checks, synthetic restore, local restart and checkpoint packaging. Live WB hosting, environment reviewers, applied protection rules, off-server backup, registry access and the first WB signed release require independent evidence. Legacy release artifacts belong to their original signer.
- Next routine work is in [the queue](QUEUE.md). For each completed slice record the change, test and reversal here or in its linked PR. Use a separate secure operations log for actual backup locations and credentials.
- Record approvals (2026-12-22): `POST .../records/{id}/reviews` submits a complete record (staff: unassigned or their own; an unassigned one becomes theirs) and lets supervisors approve, return or reopen it (return and reopen need a note). Each decision names the record revision it applies to. A submitted record cannot change; an approved one keeps its signed content, and only follow-up progress and completed rounds move on. `?review=Submitted` lists the approval queue.
- Expense payments (2026-12-22): an expense record (a template with currency, amount type and amount) keeps a payment ledger in `workspace_record_payments`. `POST .../records/{id}/settlements` pays toward or waives the current bill and `.../payments/{paymentId}/reversals` undoes the latest line. Both take the record's If-Match and an Idempotency-Key. The server works the bill out from the record as the tracker's `expensePlan` does, applies the subscription ledger rules (`ledger.ts`), and moves the record's follow-up in the same transaction. A one-off bill closes, and an approved record moves only its progress. Once a record has payments its currency stays, and while a period is part paid its schedule and status stay. Rollback: revert the PR and drop the table; records keep their values and follow-ups.
- Branches and assignees (2026-12-22): a workspace names its branches (`PUT .../branches`, supervisors only; a branch in use can't be removed). Supervisors give members a branch and department (`PATCH .../members/{userId}`). Tools, subscriptions and records have a branch, and tools and subscriptions now have an assignee as records do. Supervisors see everything. Staff and viewers see unbranched items and their own branch's, in lists, single reads, favourites, archive, overview totals, payment history and the activity feed. Staff place work only in their own branch and change only unassigned items and their own, matching `visibleToMember` and `canEdit` in the tracker. When a member leaves or becomes a viewer, their tools and subscriptions go back to unassigned along with their records. Rollback: revert the PR and drop the new columns. Every item then has no branch, which is how things behaved before.
