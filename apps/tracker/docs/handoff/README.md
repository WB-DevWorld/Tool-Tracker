# Tool Tracker handoff · v0.3.0

17 December 2026 · Frontend review, Phase 6

**Keep earlier review builds available.** Compare the [v0.2 preview](https://tool-tracker-v02-wb-4rp.elated-stone-6921.chatgpt.site) with this release. This is an independent private revision. The [original v0.1 preview](https://tool-tracker-wb-review-7rt.elated-stone-6921.chatgpt.site) remains a comparison point. [WB-DevWorld/Tool-Tracker](https://github.com/WB-DevWorld/Tool-Tracker) remains the source for the existing product. Its code, accounts and deployments are unchanged by this review.

Read the [current QA record](IMPLEMENTATION_STATUS.md), [decisions](DECISIONS_LOG.md) and [experience guide](../experience.md). The [root guide](../../README.md) explains how to run the package. Preserve the first release’s documents as historical evidence. Where they describe earlier behavior, the v0.3 implementation and dated sections below take precedence.

## Reproduce the review

1. For a source checkout, use Node.js 24, then run `npm ci`, `npm run verify` and `npm run preview`. The verification command checks TypeScript, runs the test suite, creates the static export and exercises the generated service worker against built assets. For a portable ZIP containing `out/`, run `node scripts/preview.mjs` from the extracted directory to open that build directly.
2. Use a dedicated browser profile for fictional data. First use opens Studio North. Personal starts with seven templates and no saved records or files. Choosing Sign out opens the public introduction. The simulated entry flow uses no real credentials.
3. Keep comparison builds on separate origins or in separate browser profiles to avoid a shared service worker. The v0.3 catalog uses the IndexedDB database `tool-tracker-catalog-review-v03`. No earlier data is imported automatically. A local save never sends records to another device.
4. Follow the [v0.3 review](../review-v03.md) and repeat relevant [earlier journeys](../experience.md). Capture the build, viewport, browser, sample role, workspace, action, expected result and observed result. Add new evidence to the QA record. Keep the original release available while incorporating feedback.

## Code map

| Task | Starting files |
|---|---|
| Entry, session, persistence and workspace isolation | `app/page.tsx`, `components/Entry.tsx`, `lib/model.ts`, `lib/workspace.ts` |
| Navigation, dashboard, reporting and imports | `components/Tracker.tsx`, `components/Overview.tsx`, `components/Insights.tsx`, `components/Views.tsx`, `lib/views.ts` |
| Form design, drafts and linked history | `components/Templates.tsx`, `components/RecordFields.tsx`, `components/Editor.tsx`, `components/RecordDetail.tsx`, `lib/fields.ts` |
| Calendar, financial history and review rules | `lib/schedule.ts`, `lib/finance.ts`, `lib/team.ts` and their Calendar, Finance and Team components |
| File demonstration and profile | `components/WorkspaceApp.tsx`, `components/Insights.tsx` for pinned evidence and `components/Preferences.tsx` |
| Expenses, imports and settlement | `lib/obligations.ts`, `lib/expenseImport.ts`, `lib/expenses.ts`, `components/Expenses.tsx`, `components/ExpenseImport.tsx` |
| Submission comparison and follow-ups | `lib/revisions.ts`, `components/Revisions.tsx`, `lib/team.ts`, `lib/schedule.ts`, `components/Tracker.tsx` |
| Backup, restore and test data | `lib/backup.ts`, `lib/demo.ts`, `components/Backup.tsx`, `components/Shortcuts.tsx` |

## Next gate

Collect owner feedback and complete the remaining device checks. Full backend work remains subject to explicit approval. Before integrating, inspect the current WB branch, tests, account model, migrations and deployment controls. Reconcile the [proposed service design](../engineering.md) with v0.3 and the actual service contracts. Preserve existing user access, rollback and the ability to compare the review builds.
