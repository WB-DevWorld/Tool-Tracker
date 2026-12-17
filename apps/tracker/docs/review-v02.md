# Tool Tracker v0.2 · Owner review

17 December 2026 · Frontend evaluation

**Start in Studio North.** You can explore 13 tools, 11 subscriptions and six records in a fictional organization. Switch to **Personal** for an empty workspace with seven starter forms. The profile menu’s **Sign out** action opens the public introduction and a simulated account flow. Use fictional data throughout.

[Open the previous v0.1 preview for comparison](https://tool-tracker-wb-review-7rt.elated-stone-6921.chatgpt.site). The new private preview and the downloadable copy each start with their own local data on a fresh origin. Earlier records are not imported automatically. [WB-DevWorld/Tool-Tracker](https://github.com/WB-DevWorld/Tool-Tracker) remains unchanged.

## Five minutes with the new version

1. **Start with a real decision.** Open Active subscriptions from Overview. You should see the ten active plans. Vercel is paused. In Tools, check that Figma appears under both Product design and Marketing. Try a category plus an access type. In Insights, open a department bar to inspect the contributing tools.
2. **Pay a bill in two parts.** Open Figma under Subscriptions. Enter GHS 180 against the GHS 680 bill. Its original date stays in place with GHS 500 due. Record the remaining GHS 500 and select a sample supporting file. Reopen Payment history after reload. Both entries should be visible and the second should open its original file version. The date advances one month only once. Use Reverse latest entry with a note to test a correction.
3. **Follow the service history.** In Records open Studio air conditioner. The two visits total GHS 220 in parts. Open AC filter replacement and its AC-04 service receipt. The original version is pinned even though a second version exists. Add another visit with parts and a next service date, set the record to Complete, then check Calendar.
4. **Make a tracker of your own.** In Personal, start a Recurring expense. Choose Percentage, enter a base of 10,000 and a rate of 20, and set the currency to GHS. Set a due date and choose Last day of every month under Schedule. Complete the record. Its GHS 2,000 calculation creates a reminder, separate from the payment ledger. Try changing the card fields and saving a filtered view.
5. **Review a handoff.** In Studio North, use Team to switch to Ama Mensah. Submit Studio AC maintenance. As Alex Morgan, return it with a note or approve it. A return can be edited and resubmitted. Check Ben Adams’s viewer permissions. Explore a listed collection and try previewing and revoking a local link.
6. **Try importing without committing to it.** From Tools choose Import CSV and Try a sample CSV. Check the field mapping and skipped duplicate, import the two ready rows and use Undo import before editing or linking them.

## What the numbers mean

The forecast counts active plans in the selected currency. Ranges use their lower bound and unknown amounts are excluded. A percentage uses the base amount entered for the plan or record. There is no currency conversion or automatic bank lookup. The chart uses recorded payments, including archived plans. A reversal adds a correction in the original reporting month. Trashing a plan leaves its history in reports. Permanent removal is blocked for plans with a ledger.

A record can be a draft, a scheduled obligation or a log of events. Marking an occurrence complete does not move money. Submitted and approved records are locked for editing. Use a complete, open record to try snoozing or logging a follow-up. Templates can be revised for future entries while older entries retain the form used to create them.

## Verification and remaining work

| Area | Observed result |
|---|---|
| Automated checks | Strict TypeScript and the optimized Next.js build passed. All 83 tests passed with zero skipped. The offline simulation checked 62 resources, the exact page shell, a media byte range and excluded requests. |
| Desktop browser | The count opened ten active plans. The two Figma payments changed the balance and advanced the due date from 20 December 2026 to 20 January 2027. After reload the payment file opened at its pinned version. The sample import skipped one duplicate and undo removed both imported tools. |
| Records and roles | The desktop review showed two linked visits totaling GHS 220, a pinned file, staff submission, supervisor approval and a GHS 2,000 month-end calculation after reload. The final fixture uses a dedicated fictional AC receipt. Tests check its original version reference. |
| Appearance and devices | The desktop overview was checked in light and dark modes. Physical phone and tablet layouts, assistive technology, installation, cold offline reopening and reconnection still need device checks. No accessibility certification is implied. |
| Data and identity | IndexedDB holds records and files on this browser. Anyone with this browser profile can reopen them. Clearing site data can erase them. Role switching, invitations, AccessLobby, DonLoft, peer interactions and sharing are simulations. No external reminders, payments, cloud backup, server authorization or multi-device sync are active. |

**Portability.** The source ZIP contains the app, production export, tests, sample assets, checksums and documentation. It does not include your browser’s saved work. Tools CSV import and the separate entry and payment exports are reporting tools. They cannot restore a workspace or its files.

To run the included export, extract the ZIP, open the Tool-Tracker-v0.2 directory in a terminal with Node.js 24, and run the following command.

```sh
node scripts/preview.mjs
```

Open [the local app](http://127.0.0.1:4173/). The included export needs no dependency installation. To rebuild, run `npm ci` and `npm run verify`. The root README maps the source, design research, historical audit, test evidence and proposed service contracts.

## Decision after frontend review

Confirm whether a plan, a scheduled record and an equipment visit are distinct enough for your daily work. The most consequential open workflow is whether an approved visit should let a technician log a new occurrence while keeping the approval immutable. The next engineering phase requires reconciling this model with the existing WB accounts, catalog and collections, then implementing server authorization, persistence, DonLoft evidence, reliable reminders and synchronization. Full NestJS and PostgreSQL work remains pending frontend review.
