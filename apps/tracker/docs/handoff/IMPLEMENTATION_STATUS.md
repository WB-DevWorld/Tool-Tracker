# Implementation status and QA plan

## v0.3.0 · 17 December 2026 · Phase 6

This release extends the independent [v0.2 preview](https://tool-tracker-v02-wb-4rp.elated-stone-6921.chatgpt.site) at source revision `e6c1c816d9a471005a520b4ef6f00c23128926e1`. See the [owner walkthrough](../review-v03.md), [decisions](DECISIONS_LOG.md) and [verification output](verification-v03.txt).

### What was checked

| Check | Evidence |
|---|---|
| Automated | Strict TypeScript, 131 tests with no failures or skips, Next.js production build and static export passed. The service worker simulation checked 63 static resources, shell bytes, a partial media request and cache exclusions. |
| Phone-width browser, 390 px | Entered the remaining GHS 210 after a GHS 100 payment. The weekly deadline advanced from 19 to 26 December and the new forecast returned to GHS 300. A 20% commission on a revised base of 12,000 produced GHS 2,400. After payment the forecast returned to GHS 2,000 on 31 January. |
| Expense import | In the phone-width sample workflow, supplying a commission base yielded three ready rows and two drafts. Two duplicate rows were skipped. Five imports raised the count from five expenses to ten. Undo returned the total record count to eleven. The supplied seven-row sheet was checked in memory only, with two ready and five drafts. |
| Tablet-width browser, 768 px | Compared the two submitted copies of Generator inspection, including eight reported changes and the parts total of GHS 85 versus GHS 225. Approved it and logged a follow-up. An incorrect stale-edit warning after local completion was found and fixed. |
| Desktop | Licensed carried over from Tools into the add form. The final export showed 13 tools, ten active plans, 11 records, the overdue Water delivery and the pending inspection. Opened the dashboard shortcut, approved the inspection and completed a follow-up. The review remained approved with one follow-up, four review events and no stale warning. |
| Desktop backup | Downloaded a demo backup with 35 entries, seven templates, 81 payments, ten files and 12 file versions. Reset the demo, previewed 79 versus 81 payments, confirmed replacement, then verified the 81 payments and all file counts were restored. Repeated reset and reload to confirm fresh fixtures. |

Browser observations span development and the final export. Phone and tablet tests used browser viewports, without physical hardware. Device installation, offline startup, reconnect, screen reader, large-text and storage stress testing remain open. Before committing real data, require a production service, an authorization review, backup recovery drills and migration tests. No real user was invited, charged or authenticated.

## Historical results

## v0.2.0 · 17 December 2026 · Phase 6

The private review build is ready for owner evaluation. The existing WB product and v0.1 preview are preserved. This assessment covers a local frontend with sample workspaces. The [owner guide](../experience.md) distinguishes additional journeys to try from the observed results below.

### Desktop browser checks

| Scenario | Observation |
|---|---|
| Overview and filtering | Opening Active subscriptions returned 10 active plans, matching the overview count. |
| Partial payment | Recording GHS 180 against GHS 680 left GHS 500 due. The open balance remained visible. The second GHS 500 payment advanced 20 December 2026 to 20 January 2027. After reload, the receipt opened at its pinned version from history. |
| Team review | A staff submission was approved using the supervisor sample profile. |
| Equipment history | The Studio air conditioner showed two linked visits with a combined GHS 220 in parts. A pinned attachment opened in the evidence preview. |
| Percentage and recurrence | A 20% rule on a GHS 10,000 base produced GHS 2,000. The amount and month-end schedule persisted after reload. This is a sample formula. |
| CSV round trip | The sample listed two ready rows and one duplicate. Import added Harbor and Compass. Undo removed both. |
| Appearance | The desktop overview rendered in dark mode. Returning to System restored the original preference. |

### Verification scope

The final strict type check, 83 automated tests (0 failed, 0 skipped) and optimized export passed. The generated service worker simulation verified 62 assets, exact shell bytes, media range handling and bypass rules. The desktop observations span the development pass and final build. The AC receipt fixture was refined after the equipment walkthrough. Its v1 pin is covered by the integration suite.

Run `npm run verify` in the project root. The suite covers catalog and file behavior, finance, schedules, typed fields, team roles, views and review fixtures. The service-worker check uses a simulated network and built bytes. Retain the final command output alongside release evidence. The historical results below apply only to v0.1.

**Open checks.** Real-device mobile layout, assistive technology, installation, cold offline launch and reconnect still need validation. Test both appearance modes, long input, stale tabs and storage exhaustion. Repeat the six walkthroughs on the distributed build.

**Limits.** Use fictional data only. Sign-in, roles, invitations, collection links, file custody and peer handoffs are demonstrations within this browser. There is no remote synchronization, external payment, delivered reminder, off-device backup or server-side permission enforcement. Deleting site data may remove saved work. CSV imports cover tools. The separate payment and entry extracts cannot restore a workspace.

## Historical baseline · v0.1.0

 The independent frontend covers sample entry, personal and team contexts, tools, plans, payments, renewals, configurable records, collections, local files and recovery. Full service implementation, service qualification and production readiness belong to later phases.

### v0.1 checks retained for comparison

| Check | Result and evidence |
|---|---|
| Strict TypeScript and optimized static export | Passed through `npm run verify` with Next.js 16.5.2. The export includes the PWA manifest, icons, fonts, sample files and generated worker. |
| Automated tests | 42 passed, zero failed or skipped. The 18 file and storage tests cover retained versions, downloads, archive structure, quotas, stale writes, trash and workspace boundaries. The 12 catalog tests cover currency separation, calendar anchors, history, search and link disclosure. Eight record tests cover snapshots, form validation and safe rendering. Four review tests cover 250-entry search, media byte ranges, fixture isolation and file sizes. |
| Offline model | The generated worker installed and activated in a simulated environment with 62 resources. With network fetch disabled, the root document matched the built HTML byte for byte. A video range returned the expected 32 bytes. API, cross-origin, authorization and query-string requests bypassed this handler. Browser settings also reported the cache ready during desktop review. Real device installation and cold offline startup remain open. |
| Desktop tool and payment | Created Review Studio and attached a sample. Reloaded and opened the file. Linking a GHS 124.95 monthly plan moved the active monthly total from GHS 4,308.33 to GHS 4,433.28. Recording one payment advanced 31 January 2027 to 28 February 2027. |
| Desktop record and navigation | Saved a custom draft for Osu with two parts, Switch and Seal. Reopened it, checked the rows and found the saved form after reload. Switched to Personal and back, entered the DonLoft preview, returned to Tracker and exercised the public entry flow. |
| File component checks | Earlier browser checks covered synthetic upload, download, move, rename, trash and restore, text, image and video previews, version recovery and local link creation and withdrawal. These checks used the file components during development. Repeat them on the final integrated build before a pilot. |
| Responsive and accessibility checks | Earlier development passes at 320, 390, 768 and 1440 px informed label and contrast fixes. The browser blocked the final phone-size test frame. The final Tracker layout still needs mobile sign-off. Desktop checks preceded final styling and sample cleanup. No claim of WCAG conformance. |
| Proposed service contract | The design contains 49 operations on 33 paths and 55 schemas. Structural and example checks were performed separately during design. The browser demo uses local functions. There is no running API to certify. |

### v0.1 limits at the time of review

- Use fictional examples only. The local session switch and link previews depend on one browser profile. Anyone with that profile can reopen the data. Clearing it can erase all changes. The demo has no identity provider, remote invitations, organization access controls or cloud backup.
- Uploaded bytes stay in this browser. Sample media ship with the app. Limits of 32 MiB per file and 128 MiB per workspace include versions and trash. Browser quota can be lower. Attachment references can open the latest version. Real evidence requires immutable authorized revisions.
- The billing model uses local dates and numeric amounts. One manual payment advances one billing period. No automatic debits, reconciliation, conversion, refunds or delivered reminders are connected. CSV exports omit file bytes, the payment ledger and template definitions.
- The discovery inventory covers 39 supplied project files, including ten JSON conversations. A full account-wide ChatGPT export ZIP could not be located. The [history register](../history.md) identifies the sources and their limits.

## Remaining verification gates for v0.2

| Stage | Test method and expected result |
|---|---|
| Frontend review | Repeat [P01–P09](../product.md) with sample data. Record whether a new reviewer can find an overdue plan, explain the difference between spending and commitment, and complete a repair draft without coaching. Track defects by route and severity. |
| Device and accessibility | Repeat on narrow Android Chrome, iOS Safari, tablet and desktop at 320–1440 px. Exercise menus, a long form with the keyboard open, file picking, keyboard-only use, screen reader labels, focus return, reduced motion and 200–400% zoom. No blocked action, hidden submit button or unreadable data should remain. |
| Offline and recovery | On the intended HTTPS origin, install where supported. Disconnect and cold-start after cache readiness. Edit a draft, seek in sample media and reconnect. Check a second tab, quota failure, interrupted upgrades and rollback. Preserve the last committed revision or show a recoverable error. |
| Integration after approval | Use dedicated test tenants to verify session expiry, cross-tenant denial, link revocation, idempotent payment retries, invalid data, concurrent revisions, file custody and recovery. Repeat on the WB upgrade path and verify existing accounts. |
| Production acceptance | Run accessibility, performance, security and recovery exercises with documented results. Confirm retention, monitoring, restore rehearsals and rollback ownership in the [operations guide](../engineering.md). Resolve critical defects and obtain rollout approval before use with real data. |
