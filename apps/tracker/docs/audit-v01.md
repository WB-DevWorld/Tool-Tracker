# Tool Tracker frontend audit

17 December 2026 · Decision for the product owner

**Recommendation — build v0.2 as a separate, comparable frontend revision.** Keep the current preview available and reuse its working components. Preserve the existing WB accounts, catalog and collection workflows. Assess the combined experience before committing to additional backend work.

The strongest test of the product is whether someone can record an obligation, see it when action is needed, complete it and find the evidence again. The current preview handles much of this for a fixed-price subscription. It stops after data entry for a service visit or a variable expense.

## Which build was assessed?

| Source | What it establishes |
|---|---|
| [Private Tool Tracker preview](https://tool-tracker-wb-review-7rt.elated-stone-6921.chatgpt.site) | Saved site version 1 matches the portable review build 0.1.0 at revision `8a7b9f4edfabb9118b7f964dc27d0467fa89fff6`. Local sample data, independent of WB. |
| [WB repository status](https://github.com/WB-DevWorld/Tool-Tracker/blob/0c34b59b4273166b37af5171c8b83e50e3d9533a/docs/handoff/IMPLEMENTATION_STATUS.md) | Existing account and personal software catalog application. The inspected main and staging trees matched. The [schema](https://github.com/WB-DevWorld/Tool-Tracker/blob/0c34b59b4273166b37af5171c8b83e50e3d9533a/apps/api/prisma/schema.prisma) uses Subscription as an access type. The rich plan, payment and configurable record models in the preview are separate. |
| Project history and owner clarification | The wider goal includes flexible personal and organizational tracking. Tools, subscriptions and configurable records are the selected scope. DonLoft handles files. The frontend brief permits simulated services until owner review. |

**How to interpret coverage.** Working locally means the behavior exists in the review build. Partial means an end-to-end task still has a gap. A simulation demonstrates a possible interaction. It cannot establish real identity, permissions, storage durability or message delivery. Items in the last column below are recommendations for the next review.

## Coverage and priorities

| Area | Evidence in v0.1 | Recommended v0.2 review |
|---|---|---|
| Tool catalog | **Working locally.** Add, edit, star, search, categorize, set access, switch list and card layout, and link plans. One department string per entry. | Preserve multiple department tags and dedicated access filters. Combine department, category and access. Include category counts and click through to the matching items. |
| Collections | **Partial.** Mixed entries can be grouped. Local link previews expose tool names and categories only. The WB application also has an authenticated Explore experience. | Bring forward discovery with an explicit audience. Demonstrate adding and withdrawing a contribution, revocation and a recipient preview. Protect unrelated records, payments and files. |
| Plans and payments | **Working locally for one full period at a time.** Linked or standalone plans, seats, active/paused/cancelled states, four billing intervals, five separate currencies, manual payments and renewals. | Distinguish partial, full, waived, corrected and reversed payments. Preserve recorded history when a plan is archived. Make dashboard links open the exact contributing rows. |
| General tracking | **Partial.** Equipment, expense and log templates capture individual entries. An equipment ID is a text field. An expense can have one due date. | Link multiple visits, payments or observations to one tracked item. Give it a history and a next action. Add reusable examples for a domain, a licence, equipment and a recurring expense. |
| Configurable forms | **Partial.** Text, number, date, checkbox, choice and one level of repeated rows. Required fields, drafts, template edits and per-record snapshots exist. | Let people manage templates without creating a record. Distinguish edits to this entry from changes for future entries. Add money, percentage, related-record and attachment controls where the examples justify them. |
| Cards, tables and search | **Partial.** Record details show field values. Search includes repeated values. Cards and table columns use a fixed layout. Filtering is limited to status, category and department. | Choose which fields appear on a card and in a table. Filter by custom dates or amounts, sort, and save a view such as “Equipment due this week.” |
| Dates and reminders | **Partial.** Overdue and upcoming active plans appear in Renewals. Notifications use a seven-day window. Expense deadlines and next-service fields do not feed it. | Provide one due list with a calendar option across plans, records, expiries and maintenance. Include owner, overdue state and the next occurrence. Keep forecast and recorded spending separate. |
| Personal and organization | **Simulation.** Two local workspaces and a sample profile allow context switching. | Show a staff member submitting a repair, a supervisor returning or approving it and a viewer with restricted access. Demonstrate branch and team context, invitations, revocation and access-denied states. |
| Public entry and account | **Simulation.** First use opens a sample workspace. Sign out reveals an introduction, privacy information and a sample AccessLobby entry. | Add a first-use path from a blank workspace, template selection, help, and realistic AccessLobby return, expired-session and recovery states. Keep credential entry with the identity provider. |
| DonLoft files | **Simulation.** Browser-local uploads, selection, preview, versions, downloads, links and restore. A file share can pin a version. A record attachment points at the current file. | Bind a receipt to the exact version that supported a record. Show replaced, missing and revoked files and recovery from interrupted transfers. Keep the DonLoft picker easy to reach from the record. |
| Reporting and portability | **Partial.** Monthly commitment, payment chart, recent tools, CSV of visible or selected entries, file downloads. CSV omits the payment history, template definitions and file bytes. | Add a payment export and a CSV import preview with field mapping, duplicates, row errors and undo. Keep the distinction between a report and a restorable backup visible. |
| Reliability and accessibility | **Partial verification.** Browser persistence, offline shell, network indicator, validation, trash and stale-write checks. Final mobile sign-off remains open. | Protect unsaved edits, display pending changes and conflict recovery, and test keyboard navigation, zoom, real phones, install, cold offline launch and reconnect. |

## Reproduced findings

These were isolated checks on the extracted source and synthetic data. No live user data was changed.

| Check | Observed result | Consequence |
|---|---|---|
| Enter estimated GHS 2,000 due on the 15th, unknown amount and GHS 400–450 range | All three passed the starter expense validator. Percentage failed the list of valid amount types. | A custom field can hold a percentage. The system cannot apply it to a changing base and generate a monthly occurrence. The spreadsheet’s percentage is only an example input. |
| Enter a repair with two parts and next service tomorrow | Record validation passed. The seven-day query still selected only Figma and Notion from the seeded team. | Saving a date does not schedule follow-up. |
| Record GHS 100 and vary the plan state | Active GHS 100, cancelled GHS 100, trashed GHS 0, restored GHS 100 in historical spending. | A plan’s visibility currently changes reported history. Permanent deletion also removes its nested payments. Define explicit archival and correction behavior. |
| Compare the active plan count with the destination list | The sample team has 10 active plans and 11 plans overall. The Active subscriptions and Monthly cost links both open an unfiltered subscription list. | Counts and detail views can disagree, particularly across currencies or paused plans. |
| Inspect the payment form | Zero and smaller-than-due entries pass the amount check. Every saved payment moves the renewal by a full cycle. | A part-payment can hide the remaining balance. Add explicit settlement choices or restrict the initial flow to full settlement. |

## Six acceptance tests for the next review

1. **Shared software.** Assign a tool to Operations and Finance. Find it through either department, combine with Licensed and a category, and open the results from a count. With 250 tools, find the oldest one in both search and the collection picker.
2. **Recurring obligation.** Record an estimated monthly amount due on the 15th. Change the actual amount, attach a receipt, settle part and see the balance. Settle the remainder and confirm the next due date. Archive the plan and verify the historical total is unchanged.
3. **Service history.** Record two visits for one generator. Add parts, quantity and unit cost. Choose fields for the card. Open the reminder, inspect the earlier visit and retrieve its original receipt after the file acquires a new version.
4. **Personal tracking.** Create a tracker from scratch, reuse the template, add a date and save a filtered view. Change the template without altering earlier entries. Confirm a personal record stays out of the team workspace.
5. **Organization workflow.** Submit a branch record as a staff member. Review it as a supervisor. Try editing as a viewer. Check the recipient view, revoke a link and confirm that a stale link no longer opens the item. Label all role simulations.
6. **Mobile and offline.** On a narrow phone, install the app where supported, go offline, reopen it, save a draft with two rows, reconnect and resolve a conflicting edit without losing either draft. Repeat key actions with a keyboard and at enlarged text sizes.

## Implementation sequence

**First, protect continuity.** Keep v0.1 available for comparison. Correct the payment and dashboard issues, preserve the WB catalog features, protect unsaved edits and add regression tests. Keep a single canonical product path in WB when the owner approves integration.

**Then, complete the frontend review.** Connect records, history and due dates. Add configurable views and demonstrate the organization and evidence workflows. Run the six scenarios and retain a pass, fail or unverified result for each. A calendar alone would leave most of these gaps open.

**After owner approval, extend the existing services.** Reconcile the proposed contracts with WB’s NestJS and PostgreSQL application. Address [the 100-result limit](https://github.com/WB-DevWorld/Tool-Tracker/blob/0c34b59b4273166b37af5171c8b83e50e3d9533a/apps/api/src/tools/tools.service.ts#L105-L115) and [collection permissions](https://github.com/WB-DevWorld/Tool-Tracker/blob/0c34b59b4273166b37af5171c8b83e50e3d9533a/apps/api/src/collections/collections.service.ts#L80-L121). Preserve existing account access while qualifying AccessLobby. Connect DonLoft, server authorization, reliable reminders, synchronization and recovery. Verify each workflow again against the services.

**Keep optional ideas separate.** Explore category analytics, themes and editable profiles from the older prototypes where useful. Treat AI suggestions, cross-app publishing, marketplace features and paid tiers as separate proposals. The project discussions explored these without requiring all of them for frontend approval.

## Evidence and limits

- Matched the current 39 project files to the supplied inventory by SHA-256. All five source ZIP archives passed integrity checks. Reviewed relevant passages, the ten individual conversation exports, recovery material, previous prototypes, the review source and current WB source. A complete account-wide chat archive was unavailable. Duplicated files and earlier suggestions were not counted as independent decisions.
- Primary intent comes from *Design Tracker Architecture* (source 18, lines 9–11 and 772), the physical expense sample (04, rows 5–11), *Design Modular Monolith* (27, lines 2519–2534 and 2654–2913), the WB recovery packet (36), the implementation brief (39, lines 159–161 and 639–684), and the owner’s subsequent scope clarification.
- Code evidence in the review package includes `lib/tracker.ts`, `lib/catalog.ts`, `components/RecordFields.tsx`, `components/RecordDetail.tsx`, `components/Tracker.tsx`, `components/Overview.tsx` and `components/Entry.tsx`. Compare against [WB’s tool screen](https://github.com/WB-DevWorld/Tool-Tracker/blob/0c34b59b4273166b37af5171c8b83e50e3d9533a/apps/web/src/app/tools/page.tsx#L291-L468).
- Verified the portable archive’s file checksums. Reinstalled its dependencies, reran strict TypeScript checks, all 42 automated tests and the offline simulation for 62 resources. All passed. The code and data checks above supplement the original test suite. This assessment did not certify physical devices, live peer integrations, production hosting or end-to-end access controls.
