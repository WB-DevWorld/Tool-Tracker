# Tool Tracker product intelligence and requirements

**16 December 2026 · Frontend evaluation · Independent review build**

**Owner decision.** Tool Tracker manages tools, subscriptions and configurable records. DonLoft handles files. The owner’s clarification supersedes the attachment’s description of Tool Tracker as an independent cloud drive. The attachment’s requirements for research, a usable frontend, responsive PWA design, peer boundaries and owner review still apply.

**Decision at this milestone.** Evaluate whether someone can follow a tool from initial entry through its next renewal, reconcile a recorded payment and recover the relevant supporting document. Then try a job that has no subscription, such as an equipment repair. Approval of the frontend and agreed revisions precedes full NestJS and PostgreSQL work. No change to a live account, deployment or storage provider follows from this review.

## Product intelligence

The existing software catalog answers “What do I use?” The broader project also needs “What will I owe?”, “What did I actually pay?” and “What happened to this item?” A subscription label alone cannot answer those questions. A spreadsheet can hold a monthly charge but becomes harder to maintain when one tool has several plans, a repair has several parts or a different person must find the receipt.

**Positioning.** Give individuals and small organizations one place to find the tool, the agreement or the operational record behind a decision. Begin with a short form tailored to each task. Let people group related work and open the evidence in context. The proposed advantage is continuity across these tasks without forcing the user to design a database, connect a bank or administer a company account on day one.

| Intended user | First useful outcome | Where to test it |
|---|---|---|
| Individual or freelancer | Keep a private software list and see the next personal payment. | Personal workspace, Tools and Renewals |
| Team lead | Find the team’s active services, review seats and group related tools without revealing private notes. | Team workspace, Subscriptions and Collections |
| Finance or operations coordinator | Explain why cash paid this month differs from recurring commitments. | Overview, monthly payment detail and subscription history |
| Technician or branch supervisor | Record one service visit, list its parts and reopen the supporting photo. | Records, Equipment service and attached evidence |

These audiences are pilot hypotheses. The [competitive research](tracker-research.md) compares SaaS management, personal subscriptions, expense tools, configurable forms and mobile collection. Ghanaian establishments are an appropriate first setting for testing quick manual entry and mixed-currency work. Customer demand, commercial terms and adoption remain unverified.

## Evidence and decisions

| Evidence | What it establishes | What to preserve |
|---|---|---|
| Supplied ToolTrack source at `7c0db72`, recovery materials and [WB handoff](https://github.com/WB-DevWorld/Tool-Tracker/blob/main/docs/handoff/IMPLEMENTATION_STATUS.md) | The inspected baseline has Better Auth, user-owned tools, categories, tags, collections and links. Subscription is an access label there. | Keep account continuity, the original catalog and migrations. Recheck the active WB branch before any port. Historical limits and collection permissions require fresh tests. |
| Project conversations, expense samples and two early UI studies | Configurable fields, repeating rows, personal and organizational use, reusable cards and uncertainty about amounts recur across the materials. | Support structured records and distinguish estimates from payments. Earlier pricing, storage allowances and forecasts remain scenarios. |
| EEMR 1.2 CP18, AccessLobby and POII contracts, DonLoft review materials | Identity, knowledge, storage and operational data have different owners. The [integration map](ecosystem.md) identifies candidate exchanges and their evidence. | Tracker owns the record and its use of a file. DonLoft owns managed bytes and versions in the target design. A live connection requires separate qualification. |
| Attachment and owner’s follow-up | The owner selected the tracker experience and DonLoft for files, with a working frontend for review first. | Evaluate all three record types together. Keep file browsing secondary. Do not turn a registry relationship into an assumed service. |

The [decision register](history.md) and private source inventory (kept outside this repository) cover 39 project files, 35 distinct byte sequences, five ZIP archives and ten individual JSON chat exports. Selected source, schema, prototype and conversation passages were inspected alongside the relevant repository and registry materials. The attachment matches project source 39 and contains the same brief twice. Targeted searches of saved files, ZIP metadata, Google Drive and prior context did not surface a complete account-wide conversation export ZIP. Coverage of private worktrees, deleted discussions, live infrastructure and production customer data remains unverified.

## Product requirements and acceptance criteria

These criteria define what to evaluate at the frontend gate. A requirement is not a test result. Check the QA evidence for the exact build and browser coverage.

| ID | Priority and experience | Acceptance scenario |
|---|---|---|
| P01 | Essential · Entry and context | Enter the sample workspace, change between team and personal views, and return to the public entry. Verify that results, selection, totals and attachments follow the active context. The sample profile must be clearly distinguishable from real AccessLobby sign-in. |
| P02 | Essential · Tools and discovery | Create a tool with a valid website, department, category and access type. Find it by name, change its status, star it and reopen it after reload. Switch between cards and list while retaining the current query. In a larger fixture, find the oldest tool beyond the first 100. |
| P03 | Essential · Plans and renewals | Create a standalone subscription and one linked to a tool. Enter total cost per cycle, seats, currency and next renewal. Inspect overdue and upcoming periods. Pause a plan and check that it leaves active forecasts without erasing payment history. |
| P04 | Essential · Spending | Record a payment, verify its date and amount in history, check the next renewal and inspect the payment month on Overview. Compare the selected currency against another currency. A local status change must cause no money movement or vendor action. |
| P05 | Essential · Configurable records | Start from Equipment service, Expense or General log, or build a template. Save an incomplete draft. Complete it only after required fields pass. Add, reorder, remove and undo a repeated row. Edit a template and verify an earlier, untouched record retains its saved layout. |
| P06 | Essential · Evidence | Choose an existing file or add a sample file from the device. Open it from the saved entry. Remove the attachment without deleting the file. Move a linked file to file trash and inspect the unavailable state, then restore it. |
| P07 | Important · Collections and disclosure | Group tools, plans and records. Preview the local collection link. Only the collection title and included tool names and categories should appear. Revoke the link and check the unavailable state. Inspect file links separately. |
| P08 | Important · Recovery and export | Select several rows, export the selection and compare it with a filtered export. Move an item to Tracker trash and restore it. Inspect the consequences before permanent removal. Exports must not be described as complete backups. |
| P09 | Essential · Mobile and resilience | Complete a repair on a narrow phone and compare plans on desktop. Use a keyboard to open, act and return. Check first load, empty results, a rejected save and offline reload after successful caching on a supported origin. Distinguish device storage from remote synchronization. |

## What the numbers and records mean

- **A tool** describes software and its access classification. Marking access as Subscription supplies no price or payment history. A plan can stand alone or point to a tool. The seat count describes the arrangement. The entered cost already covers all seats.
- **Monthly cost** is a comparison of active plans. Weekly totals use 52 ÷ 12, monthly totals use 1, quarterly totals use 1 ÷ 3 and yearly totals use 1 ÷ 12. GHS 1,200 yearly contributes GHS 100 to this comparison even if the whole bill is paid in January.
- **Spending overview** groups recorded subscription payments by month in the chosen currency. It excludes generic expense records. A paid GHS 1,200 bill appears as GHS 1,200 in its payment month. GHS, USD, EUR, GBP and NGN stay separate. The demonstration uses fictional amounts and device-local dates.
- **A payment entry** represents one billing period and advances the scheduled date once. It is a manual statement. Corrections, refunds, partial settlement, imported transactions, bank verification and contract notice deadlines require additional design before financial use.
- **A configurable record** carries its template snapshot and values. Supported fields are text, number, date, checkbox, dropdown and one level of repeating groups. The starter Expense template distinguishes exact, estimated, range and unknown amounts. The form designer is saved through a record. A record’s file attachments sit alongside the fields.
- **A collection** groups entries by reference. A collection link demonstrates a limited tool view in the same browser. A separate file link targets a specific version. In this review, record attachments reference local file IDs, so opening one can show the latest version. Production evidence should bind a specific DonLoft revision and purpose to an authorized record revision.

## Roadmap and decisions still needed

| Stage | Recommendation | Exit condition |
|---|---|---|
| Frontend review · now | Run the nine journeys with a personal user, a supervisor and a technician. Record time to find a renewal, interpretation errors and whether a draft can be resumed without coaching. | Owner feedback is recorded, agreed changes are reviewed, and backend work is explicitly approved. |
| Catalog and identity · after approval | Reconcile the preview model with the WB schema, retain Better Auth during a reversible AccessLobby trial, qualify tenant checks and close any remaining discovery or collection permission gaps. | Existing accounts retain access. Cross-workspace tests fail safely. Complete lists and authorized totals agree. |
| Subscriptions and records | Introduce precise monetary storage, repeat-safe payment entry, correction history, immutable template and record revisions, authorized exports and assigned review dates. Decide how much form infrastructure to share with FieldForms or FieldWorks. | Reconcile month-end and duplicate events. Demonstrate that earlier layouts remain readable and that corrections are attributable. |
| DonLoft and team pilot | Bind evidence to immutable file revisions, qualify withdrawal, retention and recovery, then test reminders with a small team. | Independent record and file checks pass. Recovery and retry produce the intended document without duplicate revisions. |
| Later opportunities | Evaluate cancellation notice alerts, seat reviews, scoped supplier receipt requests, POII evidence capture and optional MindMesh extraction. | Observed problems justify the work, permissions and data handling are approved, and each adapter can be disabled independently. |

**Outstanding policy decisions** include the pilot audience, responsibility for approving template changes, visibility of shared collections, payment corrections, notification channels, recovery targets and retention. Start with private access, manual entries and explicit evidence selection. Defer real sharing and automation until their authority and reversal paths are tested.

**Review limitations.** The independent frontend uses browser storage and synthetic data. A shared browser profile can reopen it. Local sign-out does not erase data. Site-data removal or storage eviction can remove changes. Use non-sensitive samples only. No real sign-in, remote collaboration, cloud backup, peer delivery, payment processing or production rollout is included. The [engineering guide](engineering.md) and [draft API](openapi.json) describe the proposed next phase.
