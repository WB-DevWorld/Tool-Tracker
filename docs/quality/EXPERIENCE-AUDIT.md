# Experience audit

The living record of Tool Tracker experience problems. Add new findings at the end with the next `EA-` number. Never reuse or renumber an ID. Update the status line rather than deleting history.

**Severity.** S1 blocks the affected change. S2 must be fixed before acceptance unless the owner records an exception with a mitigation and review date. S3 is a tracked minor issue. S4 is a refinement.

**Status.** Open · In progress · Fixed, awaiting recheck · Verified · Won't fix (with reason). A fix is only Verified after a retest against the original symptom on a named build.

Findings EA-001 to EA-008 come from the v0.3 review build (`c33a853`, browser-local mode, 17 December 2026). Several describe the prototype, not the server-backed build, and need a retest once the related feature is on the server.

| ID | Sev | Area | Finding | Expected behaviour | Status |
| --- | --- | --- | --- | --- | --- |
| EA-001 | S1 | Team, records | A member whose access is revoked stays the assignee of open records, including submitted and approved ones. The next inspection or renewal can sit with someone who cannot act. | On revocation, list the member's open work and move it to an eligible successor or a visible supervisor queue. Keep the original author in history. Do not delay access removal. | Fixed in the browser build, awaiting recheck. Revoking now lists open work, hands it to an eligible successor in the same branch or leaves it unassigned, and records the handover (`lib/team.ts`, test in `tests/team.test.mjs`). The server now enforces the same rule for `/api/v2` records (removal, leaving, change to Viewer), covered by an end-to-end test; the tracker's real-user build still needs to show it. |
| EA-002 | S2 | Subscriptions, payments | A renewal or payment submitted twice (for example after a timeout) must record one payment and advance the due date once. Server tests cover this; the full journey through the interface is unverified. | One payment, one next date. Estimated, recorded, reversed and renewed states are shown separately with linked history. | Open, recheck on server build |
| EA-003 | S2 | Persistence | In browser-local mode, records, roles and sharing exist only in that browser. This can be mistaken for a shared, backed-up workspace. | Server-backed features are labelled as such; browser-only previews stay hidden in real-user builds. | Fixed, awaiting recheck (PR 33 and server features) |
| EA-004 | S3 | Offline, performance | The offline cache downloads about 4.2 MB, of which about 2.5 MB is sample media. | Sample data and media are optional. Measure cold first-load bytes without demo media. | Open |
| EA-005 | S2 | Evidence, DonLoft | Approved records must keep pointing at the exact file version they were approved with. Cross-service access and withdrawal are unproven. | Evidence is pinned to a version. A withdrawn or revoked file shows a readable unavailable state and its bytes stay inaccessible. | Open, depends on DonLoft integration |
| EA-006 | S3 | Tools, filters | After adding a tool, active filters can hide the new entry, so it looks lost. | Show the new entry or a clear way to reach it, while keeping the person's filters. | Open, recheck |
| EA-007 | S2 | Collections | "Public" must say who can actually see a collection, and a tool must stay owned correctly when its creator leaves. | The audience is named in words. Creator departure, transfer and export are tested with a second workspace. | Open, recheck |
| EA-008 | S3 | Accessibility | The records table, review queue and file preview have not had a manual keyboard and screen reader check. Closing a preview must return focus to where it started. | Recorded manual keyboard, zoom and screen reader pass on the core journeys. | Open |
