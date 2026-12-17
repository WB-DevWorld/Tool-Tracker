# Decision log

The brief and clarification were received on 16 December 2026. See the [evidence register](../history.md) for earlier decisions.

| ID | Status | Decision and reason |
|---|---|---|
| D01 | Owner confirmed | Adapt the brief to tools, subscriptions and configurable records. DonLoft handles files. This keeps evidence accessible without creating a competing storage service. |
| D02 | Brief requirement | Present a working frontend for feedback. Incorporate agreed revisions before full NestJS and PostgreSQL implementation. |
| D03 | Review implementation | Keep the WB application untouched. Export an independent static Next.js PWA that opens on a sample workspace so the owner can evaluate real workflows immediately. Public entry is reachable through Sign out. |
| D04 | Review implementation | Store synthetic entries and sample uploads in IndexedDB, compare revisions on save and preserve separate workspaces. This supports repeatable offline review in one browser. It provides no cross-device identity or collaboration. |
| D05 | Review implementation | Separate software, plan and payment. Use the full plan price once, show monthly equivalents and actual payment history separately and keep currencies distinct. Preserve the scheduled billing day across short months. |
| D06 | v0.1 review implementation | Save a template snapshot on each record and allow one level of repeating groups. Keep an expense estimate outside the payment ledger. A local attachment opens its current file version. |
| D07 | Proposed for review | Preserve existing WB account access while qualifying AccessLobby. Bind evidence to authorized DonLoft revisions and validate access on both sides. Verify actual peer contracts before connecting any service. |

## v0.2 review decisions · 17 December 2026

| ID | Status | Decision and reason |
|---|---|---|
| D08 | Owner direction | Implement the recommended frontend expansion. Preserve v0.1 for direct comparison and keep the WB repository unchanged. The frontend approval gate remains in effect. |
| D09 | Review implementation | Studio North opens with fictional examples. Personal starts empty with the same seven starter templates. Store each workspace locally. Keep the profile label, appearance and simulated authorization role distinct. |
| D10 | Review implementation | Templates support reuse, revisions, featured fields, calculations, conditional controls and record-specific edits. Keep the saved layout of prior records. Link multiple visits to an asset and surface record deadlines alongside plan renewals. |
| D11 | Review implementation | A positive partial payment leaves the current due date open. Full settlement or an explicit waiver advances the period. Reverse the latest eligible entry with a reason to correct it. Include archived plan history in spending and prevent permanent deletion of plans with financial history. |
| D12 | Review implementation | Supersede D06’s file behavior. Pin new record evidence to the file version current at attachment time. Preserve the reference when the file changes. Show an unavailable state when the pinned bytes cannot be retrieved. A production connection still needs independent authorization for the record and the file. |
| D13 | Review implementation | Demonstrate Staff, Supervisor and Viewer contexts, branches, assignment, submission, return, approval and local invitations. Explore exposes tool names and categories in recipient previews. The local profile selector deliberately allows role changes for review. |
| D14 | Review implementation | CSV imports cover tools only. Provide separate extracts for entries and the payment ledger. Keep local draft and conflict recovery separate from backup and remote synchronization. |
| D15 | Proposed for integration | Recheck WB discovery limits and collection permissions. Reconcile v0.2 financial, role, template and evidence fields with the draft API. Confirm peer contracts before sending any data. |

## Still open

The owner review covers navigation, form depth, renewal handling and the file handoff. Decide how to log later occurrences against an approved record without changing its signed-off contents. A separate linked event is one option. After feedback, agree on the pilot audience, correction policy, sharing defaults, template authority, delivered notification channels, retention and recovery objectives. See [product priorities](../product.md). No real integration, migration or production rollout has been authorized by a local preview.

## v0.3 review decisions · 17 December 2026

| ID | Status | Decision and reason |
|---|---|---|
| D16 | Owner direction | Evaluate the remaining gaps and implement the recommended next frontend version. Keep v0.2 separately available. D01 and D02 still apply. |
| D17 | Implemented for review | Keep an expense as a configurable record. Reuse the settlement rules within that record so payments can appear in spending without inflating the plan count. Apply each percentage to its confirmed period base and keep the normal forecast for the next period. |
| D18 | Proposed role rule in preview | Preserve each submission. Permit a supervisor or assigned staff member to append operational progress to an approved record. Changes to the signed fields require the supervisor to reopen it with a reason. These are UI rules pending server authority. |
| D19 | Implemented for review | Extend D14 to mapped expense CSV input. Pause ambiguous rows as drafts. Exclude duplicates and never create a payment from a listed amount. Offer undo for newly imported entries that remain unchanged and unlinked. |
| D20 | Implemented for review | Use a versioned single-workspace backup format, verify contents before restore and ask for explicit replacement. Sharing tokens, local view presets and appearance do not travel. No encryption or cloud sync is provided. |
| D21 | Integration proposal | Treat the old API proposal as a starting point. Add server-issued submission IDs and revision checks, separate approval and operational events, idempotent settlement and reversal, workspace roles, verified DonLoft version references, migration and recovery. |
