# Work queue

Take the first unfinished item after confirming it still applies. One PR at a time. Record evidence here or in the PR. Items marked **owner** need the owner's approval before merge (see the 2026-12-17 decision log). On 2026-12-17 the owner approved building and merging the v0.3 backend slices, including their new tables.

## Now

- [ ] Package `apps/tracker` for staging alongside the existing stack. **owner** (deployment configuration, needs a staging server)

## Next

- [ ] Server store in `apps/tracker` (`lib/store.ts`) backed by `/api/v2`, switchable per feature.
- [ ] Sign-in in `apps/tracker` through the existing Better Auth endpoints. Needs a server build or reverse proxy instead of the static export.
- [ ] Collections, shares and attachments under `/api/v2`. **owner** (schema)
- [x] Expense payments on records under `/api/v2`, with the tracker's Expenses view on in real-user builds (2026-12-22). Payment history keeps the subscription ledger's rules; each line moves the record's follow-up.
- [ ] Expense import. **owner** (schema)
- [x] Templates, records and revisions under `/api/v2`, with assignees and handover of open work when a member leaves, is removed or becomes a viewer (2026-12-21).
- [x] Record approvals (submit, return, approve, reopen) under `/api/v2` (2026-12-22). The tracker's team approvals switch on with the team workspace.
- [x] Template field types, conditions and calculations match the tracker's template editor (2026-12-21).
- [x] Records in Trash and favourites, template archive and featured fields under `/api/v2` (2026-12-21).
- [x] Record follow-ups, departments, related items and template keys under `/api/v2` (2026-12-21).
- [x] Connect the tracker's Records and Templates views to `/api/v2` in real-user builds (2026-12-21). Expense payments and record approvals stay demo-only until their APIs land.
- [ ] Expense payments on records under `/api/v2`, then turn on the Expenses view.
- [ ] Calendar, reminders and reporting.
- [ ] Retire `apps/web` once every capability is covered.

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
