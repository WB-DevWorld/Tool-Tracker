# Work queue

Take the first unfinished item after confirming it still applies. One PR at a time. Record evidence here or in the PR. Items marked **owner** need the owner's approval before merge (see the 2026-12-17 decision log). On 2026-12-17 the owner approved building and merging the v0.3 backend slices, including their new tables.

## Now

- [x] Package `apps/tracker` for staging alongside the existing stack (2026-12-21): staging serves the tracker and its API, and deploys the staging branch once CI passes.

## Next

- [x] Server store in `apps/tracker` (`lib/serverStore.ts`) backed by `/api/v2`, switched on per feature in `lib/features.ts`.
- [x] Sign-in in `apps/tracker` through the existing Better Auth endpoints, behind the tracker's reverse proxy. AccessLobby sign-in is built and off; it waits on a registered client (see `docs/identity`).
- [x] Collections under `/api/v2`, on in real-user builds (2026-12-22): supervisors create them. Who may change them was corrected on 2026-12-24 (next line).
- [x] `/api/v2` collections follow the owner's 17 December rule (2026-12-24): only the owner edits, deletes or removes items, with separate switches for "others can add" and comments (KI-01).
- [x] Read-only share links for collections under `/api/v2`, on in real-user builds (2026-12-22).
- [x] Attachments (2026-12-23): files on tools, subscriptions, records and payments, kept in DonLoft. Off until Tool Tracker is registered as a service there (`docs/ATTACHMENTS.md`).
- [ ] Switch removing accounts on, once the owner confirms the waiting period and [what goes and what stays](../security/SECURITY_AND_PRIVACY.md#deleting-an-account). **owner**
- [ ] Turn attachments on in staging: register, approve and connect the service, then set its ID and key. **owner**
- [ ] File shares, file fields in templates, and files in backups.
- [x] [Storage report](../../deploy/storage-report/README.md) for shared servers, with tests for the owner's eight safety points (2026-12-24). It removes nothing.
- [ ] Download staging's images from GitHub instead of building them on the server: [three steps](../../deploy/staging-server/README.md#download-the-images-instead-of-building-them). **owner** for the first two
- [ ] Install the storage report on staging, then production. The first run is by hand, at an hour agreed with the other teams. **owner**
- [x] `deploy/staging-server/deploy.sh` no longer clears build cache that other projects share (2026-12-24). The new script was installed on the server on 27 December.
- [ ] Keep our promises to the other teams on the shared servers, with dates: [Shared servers](../operations/SHARED-SERVERS.md#what-tool-tracker-promised).
- [x] Expense payments on records under `/api/v2`, with the tracker's Expenses view on in real-user builds (2026-12-22). Payment history keeps the subscription ledger's rules; each line moves the record's follow-up.
- [x] Expense import: CSV rows become ordinary expense records, so it needs no new tables. It is on in real-user builds (2026-12-22).
- [x] Templates, records and revisions under `/api/v2`, with assignees and handover of open work when a member leaves, is removed or becomes a viewer (2026-12-21).
- [x] Record approvals (submit, return, approve, reopen) under `/api/v2` (2026-12-22), used by the tracker's team workspace.
- [x] Template field types, conditions and calculations match the tracker's template editor (2026-12-21).
- [x] Records in Trash and favourites, template archive and featured fields under `/api/v2` (2026-12-21).
- [x] Record follow-ups, departments, related items and template keys under `/api/v2` (2026-12-21).
- [x] Connect the tracker's Records and Templates views to `/api/v2` in real-user builds (2026-12-21). Expense payments and record approvals stay demo-only until their APIs land.
- [x] Branches, member branch and department, and assignees on tools and subscriptions under `/api/v2`. Staff and viewers see only their branch and unbranched items, and staff change only unassigned items and their own (2026-12-22).
- [x] Team workspace in the tracker's real-user builds, backed by the person's organization workspace: start or join a team, invitation links, access, branches, removal with handover, team items and approvals (2026-12-22). Invitations are links; email delivery waits for an email provider.
- [x] Backup and restore in real-user builds (2026-12-22). Restoring on the server moves items missing from the backup to Trash and keeps payment and approval history, which can't be undone.
- [x] Calendar, in-app reminders and reporting in real-user builds (2026-12-22): they read follow-ups that the server keeps (date, repeat, lead time, snooze), so nothing stays only in the browser.
- [x] Email reminders (2026-12-22): each person turns them on and picks days (at most 5 before the due date and 3 after) for everything they are responsible for, and can choose no emails or other days for any one reminder. Sent over SMTP once `SMTP_HOST` and `MAIL_FROM` are set; off until then.
- [x] Last day to cancel, trial end and automatic renewal on subscriptions, with reminders that count from the last day to cancel, and a reminder job that reads only what is due (2026-12-28).
- [x] One question on the first screen, short forms for subscriptions, expenses and tools, and new expenses that start as Complete (2026-12-28).
- [x] Fill from text (2026-12-23): paste a receipt, invoice or email and AI fills in the add form for tools and subscriptions. Off until `ANTHROPIC_API_KEY` is set.
- [ ] Turn Fill from text on in staging: the owner agreed on 24 December. Staging takes the key through `set-ai-key.sh`; then try it with real receipts. **owner** (create the key with a spend limit and add it)
- [ ] Fill from text on production. **owner** (separate approval, after it has worked on staging)
- [ ] AI spend history, a monthly budget and admin switches. Needs new tables. **owner**
- [ ] Retire `apps/web` once every capability is covered. **owner** (goes with the production plan)

## Completed 2026-12-17

- [x] Public collections: only the owner edits, deletes or removes tools (PR #18). The owner can open them to contributions and comments (PR #23).
- [x] `apps/tracker`: the v0.3 frontend with typecheck, tests, static build and offline check in CI (PR #19), plus a storage seam (PR #21).
- [x] Paged tool search, `GET /api/v1/tools/search` (PR #20).
- [x] `/api/v2` workspaces, members, roles and workspace tools (PR #22).
- [x] `/api/v2` subscriptions with exact decimal amounts (PR #24), and payments, reversals and renewals (PR #25).
- [x] `/api/v2` overview and options (PR #27).
- [x] `/api/v2` activity feed, atomic archive and restore, and personal favorites (PR #28).
- [x] Organization workspaces with invitation links, member roles and leaving. Invitations are links for now; email delivery waits for an email provider.
- [x] Promotion of staging to main at 13ce366 (PR #26).

## Completed before 2026-12-17

- [x] Empty category state in the tool editor (PR #13).
- [x] Explain the 100-tool search scope (PR #15).
