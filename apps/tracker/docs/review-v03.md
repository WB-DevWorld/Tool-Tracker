# Tool Tracker v0.3 · Owner review

17 December 2026 · Frontend evaluation

**v0.2 left important gaps.** A staff member could submit a record, but a supervisor could not compare two submitted copies. A recurring expense could show a due date, but only a subscription could carry a payment history. CSV reports could not restore a workspace. This release addresses those three workflows and improves tool discovery and custom forms.

**Start in Studio North.** The fictional team has 13 tools, 11 subscriptions, 10 active plans and 11 records including five expenses. Personal starts empty with seven starter forms. Sign out from the profile menu for the public introduction. Use made-up examples and non-sensitive files. Someone using the same browser profile can reopen the workspace.

Compare [v0.2](https://tool-tracker-v02-wb-4rp.elated-stone-6921.chatgpt.site) and [v0.1](https://tool-tracker-wb-review-7rt.elated-stone-6921.chatgpt.site). They have separate storage. The review leaves the [existing WB product](https://github.com/WB-DevWorld/Tool-Tracker) unchanged. No previous data migrates automatically.

## A six-minute review

| Start here | Try this | Expected result |
|---|---|---|
| Overview or Team | Open Generator inspection and choose Compare versions. Read the return note. | The parts total rises from GHS 85 to GHS 225. The second submission adds oil, the test result and supporting evidence. |
| Generator inspection | Approve the revision, then log a follow-up with a note. | Approved fields stay locked. The follow-up carries its own date and author. A supervisor can reopen the record with a reason. |
| Expenses | Open Generator fuel. Its estimate was GHS 300, the bill was GHS 310 and GHS 100 has already been recorded. Record the remaining GHS 210. | The history totals GHS 310 for that bill. Its date advances one week. The following estimate returns to GHS 300. No new software subscription appears. |
| Expenses | Open Studio revenue share and use 12,000 as the base for this period. | The bill becomes GHS 2,400 at 20%. After recording it, the next month-end forecast uses the original 10,000 base and returns to GHS 2,000. |
| Expenses | Open Overdue, then Water delivery. Compare Scheduled and Payments. | The unknown price stays pending until supplied. Scheduled amounts and recorded payments remain separate. Change the month or currency, filter the rows, download the report or print a page. |
| Tools | Choose Licensed, then Add tool. Try Categories and the name and date sorts. | The editor picks Licensed automatically. A category selection carries over too. You can still type a different category. |
| Templates | Add long text, email, phone, web address and time fields to a new form. Try a repeating group, a calculation, a file and a related record. | The form validates typed values. Each saved record keeps its template snapshot when the form changes later. |

Dates are relative to first use. For a fresh sample set, a supervisor can choose **Settings → Reset Studio North demo**. Back up any edits first. Reset leaves Personal alone. Undo reset is available on Overview until another save or reload.

## Import a sheet safely

Open **Expenses → Import expenses** and choose the sample. Review mapped columns, the GHS and date defaults and the proposed records. In a fresh Studio North, both Delivery run rows match a sample expense. Duplicate names are skipped. Supply a 10,000 sales base for Partner commission and check the 4% calculation. Import the five eligible rows, including drafts, then choose **Undo import** before changing or linking them.

The separate check against the supplied physical expense sheet recognized all seven rows. Two were ready and five needed clarification. Missing dates, ambiguous terms and missing percentage bases should be decided by the owner. The test ran in memory. The private sheet and its rows are absent from the sample app. This importer accepts UTF-8 CSV files up to 2 MB and 500 expenses. It creates records without inventing past payments. Drafts do not activate reminders.

## Read the figures

- **Monthly plan cost** is the monthly equivalent of active subscriptions in the selected currency. Plan ranges use the low end. Unknown amounts are excluded. **Spending overview** combines recorded subscription and expense payments.
- **Scheduled** shows outstanding amounts and projections for the selected month. Ranges contribute low and high estimates. Unknown amounts are counted separately. **Overdue** spans months. Per-event expenses do not generate an invented calendar date.
- **Payments** uses the payment date, including corrections and archived history. A waiver has no cash value. A reversal preserves the original entry. Changing a filter narrows the rows and CSV. Summary totals still cover the selected currency and period. Printing covers the displayed page, up to 50 rows.
- There is no exchange-rate conversion, external account lookup or money movement. A plan with a subscription cost and an expense for that same bill can duplicate the cost. Enter each bill in one place.

## Test recovery

In Personal or as the Studio North supervisor, open **Settings → Backup and restore**. Download a backup, make a sample change, then choose the file to compare its counts with this device. Restoring replaces the selected workspace, including its history and files, only after confirmation. Make a separate backup of the current state if you want to keep it.

A **.ttbackup** file is unencrypted. Use your own trusted files. It carries the workspace catalog, templates, recorded payments, submissions, collections, activity, trash and uploaded file versions. The reader checks the workspace, data structure and checksums. Built-in samples rely on the copies bundled with this release. Restored local share links are disabled. Saved views and appearance stay on the original device. A CSV report and the application ZIP do not contain a backup of browser changes.

## Coverage and remaining decisions

| Area | Status |
|---|---|
| Working in the browser | Tool catalog and collections, plans, expense register, payments and reversals, records, configurable templates, search and saved views, calendar, approvals, local file versions, import, reporting and backup. |
| Demonstrated with sample data | AccessLobby entry and recovery, staff and viewer roles, branches, invitations, recipient links, DonLoft evidence and peer handoffs. The role switcher lets a reviewer try each experience. |
| Still to verify | Physical phones and tablets, keyboard and screen reader use across all workflows, installation, cold offline launch, reconnect and storage pressure. Browser width checks and service-worker simulation cover only part of this work. |
| After frontend approval | Reconcile the existing WB schema and account flows. Implement server-enforced permissions, durable PostgreSQL records and history, authorized DonLoft file access, synchronization, background reminders and delivery. Test migration, recovery and access before rollout. |

The assessment used the 39 supplied project sources, including ten exported conversations, recovery material, early prototypes, the physical-expense sheet, the current brief and the earlier review builds. A complete account-wide chat archive was unavailable. The project inventory in the ZIP records the supplied files. Historical suggestions such as a public marketplace, monetization and AI are separate product decisions.

**Recommended decision.** Review whether staff assigned to an approved record should be able to log new follow-ups while its approved fields stay locked. v0.3 demonstrates that rule. If these workflows fit, use this version as the baseline for integration and device checks. Another general redesign is unnecessary unless daily use reveals a specific gap.

## Run the portable copy

Extract the full ZIP. From the Tool-Tracker-v0.3 folder with Node.js 24, run the following command.

```sh
node scripts/preview.mjs
```

Open [the local app](http://127.0.0.1:4173/). The prebuilt copy needs no dependency installation. Use a fresh browser profile for independent comparisons. For a source rebuild, run `npm ci` and `npm run verify`. The README points to the QA log, test cases, design history, proposed service contracts and integration plan.
