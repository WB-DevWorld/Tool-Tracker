# Work queue

Take the first unfinished item after confirming it still applies. One PR at a time. Record evidence here or in the PR. Items marked **owner** need the owner's approval before merge (see the 2026-12-17 decision log).

## Now

- [ ] Restrict public-collection edits and deletion to the owner. Signed-in users keep read access and can add or remove their own tools. **owner** (permissions)
- [ ] Add the v0.3 frontend as `apps/tracker` with its typecheck, tests, static build and offline check in CI. Demo mode, no server calls yet.
- [ ] Package `apps/tracker` for staging alongside the existing stack. **owner** (deployment configuration, needs a staging server)

## Next

- [ ] Server-side paging and search for tools so no tool is hidden beyond the newest 100.
- [ ] Data adapter in `apps/tracker` with a browser-local mode and a server mode, switchable per feature.
- [ ] Sign-in in `apps/tracker` through the existing Better Auth endpoints.
- [ ] Workspaces, members and roles (Better Auth organization plugin), with a personal workspace per user. **owner** (schema, permissions)
- [ ] Catalog on server data: tools, tags and collections.
- [ ] Subscriptions, payments and reversals with exact decimal amounts. **owner** (schema)
- [ ] Expense register and import. **owner** (schema)
- [ ] Templates, records, revisions and approvals. **owner** (schema)
- [ ] Calendar, reminders and reporting.
- [ ] Retire `apps/web` once every capability is covered.

## Completed before 2026-12-17

- [x] Empty category state in the tool editor (PR #13).
- [x] Explain the 100-tool search scope (PR #15).
