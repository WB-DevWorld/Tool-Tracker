# Information architecture, flows and design system

## v0.3 · 17 December 2026

Follow the [current walkthrough](review-v03.md). Older versions below document the evolution of the product. The newer experience keeps the same catalog, forms and DonLoft boundary.

| Start | Interaction | Result to check |
|---|---|---|
| Overview | Open an overdue item or a pending review | One item opens directly. Several open the matching calendar or team queue. |
| Tools | Pick access and category, then Add tool | Both choices carry into the form. Counts reflect the other filters. |
| Expenses | Review a sheet, complete drafts, settle a bill and compare Scheduled with Payments | The report separates projected dates, outstanding balances and cash. The dashboard counts the payment once. |
| Team | Compare submissions, approve a revision and log a follow-up | Prior evidence and the approved fields stay intact while a separate event records the latest work. |
| Settings | Back up a demo workspace and preview a restore | The confirmation compares counts and identifies the replacement scope. Reset is a separate Studio North action. |

## v0.2 · 17 December 2026

Start with **Studio North** to inspect the sample operation. Switch to **Personal** for a blank workspace with seven starter templates. Sign out from the profile menu to try the public introduction, personal onboarding and sample AccessLobby return or recovery screens. These actions change local views. Anyone with the browser profile can reopen its contents.

### Navigation

| Location | What to try |
|---|---|
| Overview | Open a count to see its contributing items. Compare the selected currency’s active monthly forecast with payments already recorded. |
| Tools | Add a tool, select multiple departments and combine category and access filters. Import a tools CSV, review field mapping and excluded rows, then undo a trial import before editing its entries. |
| Subscriptions | Link a plan or save a standalone obligation. Record part or all of a bill, waive an outstanding amount with a reason, or reverse the latest eligible entry. Download All payments CSV for the full local ledger. |
| Records | Use a saved form, create a one-off layout, link an asset or attach supporting evidence. Keep repeatable parts inside a visit and save later visits as separate records. |
| Calendar | Navigate Month, Week, Agenda and History. Filter plans and records by assignment. Review the next due date, snooze a record reminder or log a completed occurrence. |
| Templates | Start from Equipment service, Expense, General log, Domain renewal, Licence or certificate, Generator or asset, or Recurring expense. A supervisor or personal owner can design, preview, duplicate, version and archive templates. |
| Insights | Compare access types, categories, departments, forecasts and payments. A tool can appear in multiple department counts. Range forecasts use their lower bound. Unknown amounts are excluded from the total. |
| Team | Switch among sample profiles, filter branches, manage roles and invitations, review submissions and inspect local membership history. |
| Explore | Find listed team collections, contribute or withdraw a tool and check recipient visibility. A supervisor controls listing and local link access independently. |
| Starred and collections | Reuse entries across groups without copying them. Recipient previews show the collection title and included tool names and categories. |
| DonLoft files | Select local files, keep versions and restore deleted files. Record evidence opens the exact pinned version when available. |
| Trash | Recover Tracker entries. Plans with financial history remain protected from permanent removal. File trash is separate. |
| Profile, Settings and Help | Choose Light, Dark or System appearance, edit a local display name, inspect storage and offline state, or try the Connections previews for AccessLobby, DonLoft, POII, ResearchFlow, MindMesh and SearchMesh. |

Workspace search covers active entries. DonLoft has a separate file search. The views toolbar offers Table, Cards, Compact, Timeline and Board where applicable. Timeline uses the last modification date. Board groups work by status. Use Filters to select custom fields and columns, then **Save or open a view** to return to a useful arrangement. Saved views are scoped to the local workspace, section and sample profile.

### Six owner journeys

These are acceptance scenarios to try. The [QA record](handoff/IMPLEMENTATION_STATUS.md) gives the precise checks already observed.

1. **Find software across departments.** Open Figma in Studio North. Look for it through Product design and Marketing separately, then narrow the results by access and category. In Insights, open a department bar. Compare its count with the list. For a larger test, import fictional tools and confirm an early row remains searchable in Tools and Explore’s contribution picker.
2. **Separate a bill from a payment.** On a fresh sample, open Figma’s GHS 680 plan. Record GHS 180 and select a supporting file in the payment form. Confirm the GHS 500 balance and unchanged due date. Settle the balance and check that the renewal advances once. Try a reversal with a reason, inspect the history and compare the ledger with the forecast. Moving a plan to Trash should leave prior payments in reported spending.
3. **Follow a service history.** In Records, open Studio air conditioner and inspect its two linked visits. Open the pinned AC-04 service receipt on AC filter replacement. Version 1 should open even though version 2 exists. In DonLoft, add a newer version of that sample file. Reopen the earlier visit and check its original evidence. Add another linked visit, enter parts and quantities and choose the next service date. Look for the date in Calendar.
4. **Create a personal tracker.** Switch to Personal and design or duplicate a template. Choose fields for cards, add a date and save a record. Save a filtered view. Change the form for future entries and verify the older record keeps its layout. Try a Recurring expense at 20% of a GHS 10,000 base with Month end frequency. The expected result is GHS 2,000. This calculation alone creates no payment.
5. **Review work and sharing.** In Studio North, open Team and choose Ama Mensah. Open a completed Osu record assigned to her and submit it. Switch to Alex Morgan to return it with a note, resubmit as Ama, then approve as Alex. Check that Ben Adams has a read-only view. In Explore, contribute a tool as staff and withdraw it. Preview and revoke a local collection link as supervisor. A stale link should show an unavailable state.
6. **Check mobile recovery.** On an intended phone and origin, load the production export online and confirm the shell is cached. Start offline and save a draft with two parts. Reconnect and reopen it. In two tabs, deliberately change the same record. Check that a stale edit can be retained as a copy where offered. For a subscription conflict, reopen the latest plan to protect payments. Repeat with keyboard navigation and enlarged text.

### Review boundaries

**Scheduling and approvals.** A dated record enters Calendar when complete. Submitted and returned records are withheld during review. Approved records remain visible with locked contents. To try completion or snoozing, use a complete record still open for edits. A per-event record has no automatic due date. A schedule completion logs an occurrence separately from a subscription payment.

Browser data stays on this device. Closing a dialog can discard unsaved input, so save drafts explicitly. Browser-local saves, a cached application shell and multi-tab revision checks do not provide remote sync or backup. Entry CSV and Payments CSV are separate extracts. They exclude file bytes and the complete form library. Use synthetic information and check appearance, device and permission behavior again before a pilot.

## Visual system

The original light palette and interaction patterns below carry forward. Profile & appearance adds Light, Dark and System modes. Dark mode uses #ECEFF9 for ink, #ACBAD2 for secondary text, #334159 for dividers and #94B3FF for the action accent. Keep review states, balance labels and selection text visible without relying on color. The calendar aligns dates with the agenda and keeps projections separate from history.

The folded blue mark and Inter Variable wordmark identify Tracker. Saturated product marks help identify known software quickly. Unknown tools get an initial and records use a clipboard. The four summary icons group operational facts. One blue line denotes recorded payments. The displayed currency and month labels carry the meaning even in monochrome.

| Token or component | Design rule |
|---|---|
| Canvas, surface, ink | #F8F9FC around white content, #191E30 primary text, #667085 secondary text, #E4E7ED dividers |
| Action, selection, destructive | #345DF5 primary actions and focus, #EAF0FF selections, #C13233 destructive text. Active, Paused and Draft also have explicit labels |
| Type | Inter Variable, system fallback. Body 1 rem, most actions about 0.9 rem, secondary metadata about 0.8 rem, section titles about 1.1 rem, page headings about 1.9 rem |
| Spacing and shape | Base increments of 4 and 8 px with 12, 16, 20, 24 and 32 px groups. Controls use 8–11 px corners, content surfaces 15 px and dialogs 19 px. Borders separate persistent content. Floating menus and dialogs gain elevation |
| Layout | At full width a fixed rail and bounded main canvas. Four summary tiles, a spending and renewal pair, then inventory. At narrower widths the rail becomes a drawer, summaries wrap to two columns and the panels stack. Narrow tables prioritize name and status, with details available on tap |
| Entry controls | Native labeled fields, date, numeric and select controls, repeatable row groups, descriptive empty states, visible failures and separate destructive confirmations. The editor keeps its submit controls in view |
| Interaction | Context actions open from the ellipsis or secondary click. Escape closes dialogs. Ctrl or Command with K focuses search. File selection also works without dragging. The chart exposes a named button per month and a payment list. Motion respects reduced-motion preferences |
| Feedback | Skeleton on first read, progress for file saves, local notification on save, dedicated unavailable and no-results states, explicit device quota, reload guidance after stale writes and a network banner |

Use the components in `components/Kit.tsx` and the CSS variables in `app/globals.css` as the base. Domain components keep their own stylesheets. A future design audit should check 200% and 400% zoom, reading order and screen readers, low-end Android, localized currency and time rendering, touch targets, long filenames and intermittent connectivity before a pilot.

## v0.1 historical reference

The following notes describe only the original preview. Its fixed renewals list, full-period payment assumption, populated Personal catalog and current-file attachment behavior changed in v0.2.

### Earlier navigation

The first visit opens the sample team and Overview to make evaluation immediate. Use the profile menu to sign out to the public introduction. This is a local session choice. It never authenticates the user.

| Location | What belongs here | Key action |
|---|---|---|
| Overview | Active monthly commitment, total tools, active subscriptions, records, payments over time, upcoming renewals and recently changed tools | Inspect the payment month or open a plan |
| Tools | Software inventory with category, department, access, site and status | Add a tool, then link a plan |
| Subscriptions | Independent commitments and plans linked to tools, cost per period, seats, plan history | Pause, cancel or log one payment |
| Records | Template snapshots, fields, repeating groups, drafts, completion and supporting files | Create from a template or design one |
| Renewals | Active plans in date order | Separate overdue from future dates and record a payment |
| Starred and collections | Personal shortcuts and named groups referencing the original items | Group without duplicating, optionally preview tool names and categories |
| DonLoft files | A local stand-in for selecting, uploading, reviewing, versioning and recovering files | Return to the dashboard or attach via a Tracker form |
| Trash | Removed Tracker entries | Restore or explicitly purge. File trash is separate |
| Settings, notifications and activity | Currency, local limits, events, seven-day reminders and offline status | Check the current context and what is retained |
| Public views | Introduction, privacy explanation, sample entry and a limited recipient view | Enter the demo or inspect a local link |

The browser hash carries navigation so Back and Forward work on a static host. Dialogs are transient. Search operates across active Tracker entries in the selected workspace. File search is scoped to the DonLoft preview. Row/card changes retain query and selection. Navigating to a new workspace or section clears temporary selection.

### Earlier walkthroughs

1. **Reconcile a tool and a plan.** Open Tools, add a free tool and attach a text file. Open it and add a GHS 1,200 annual plan with four seats. The price covers all four. The monthly commitment grows by GHS 100. Log GHS 1,200 against the renewal and open that month’s chart point to see the individual payment. Pause the plan. Its contribution disappears from current commitments and the payment stays in history. A separate USD plan gets its own total.
2. **Capture a maintenance job.** Open Records and choose New record. Enter a name and Equipment service. Add two parts, reorder the rows and save a draft. Reopen the record, add missing values, switch to Complete and save. Edit the form for the next visit and check that an older record still has its original labels.
3. **Track an uncertain bill.** Select Expense. Choose Unknown, then switch to Range and supply a lower and upper figure. Compare the saved fields with an exact bill. These records do not affect subscription spending. The distinction prevents a forecast or an unpaid bill from counting as a payment.
4. **Control disclosure.** Create a collection with one tool, plan and record. Enable its local link, save and reopen Manage collection. Open the local link and verify only the tool name and category appear. Revoke it and retry. Changing the association should leave the original items intact.
5. **Follow the evidence.** Open an attachment from a record. Under Versions, add a revision of the same format. Restore an earlier file as a new version. A local file link stays pinned to its original version. The Tracker attachment follows the current file in this preview. Review the immutable evidence requirement in the proposed contract before using real records.
6. **Check continuity.** Add a sample in Personal and return to Studio North. Search across entries, change the layout and select multiple items. Export the selection as CSV. Move a test item to Trash, reload, restore and confirm the link to its file still works. A CSV is a list extract. It omits file bytes, template definitions and the payment ledger.
