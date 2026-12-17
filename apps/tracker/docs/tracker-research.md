# Tool Tracker competitive research

**16 December 2026 · Product, finance and field operations**

**Recommendation.** Give a small team one place to answer three questions about a tool, subscription or operational record. Who owns the next action? When does it matter? Where is the supporting evidence? Start with quick manual capture, a reliable list of upcoming decisions and reusable forms. Let DonLoft handle file storage when its connection is ready.

This report follows the owner’s clarification that tools, subscriptions and configurable records are the primary product. It draws on first-party documentation, the supplied expense examples and the project’s historical design discussions. The recommendations are testable proposals. No competitor account, bank connection, customer interview, willingness to pay or production integration was verified.

## Why start with a small Ghanaian team?

The [Ghana Statistical Service’s 2024 IBES I summary](https://ghin.statsghana.gov.gh/business-and-economy) reports that **90.4% of establishments had one to five people engaged**, including owners and unpaid workers. Its enterprise section puts use of digital finance at **37.2% of establishments**. Those are establishment measures. They do not predict software demand or the payment habits of a particular customer.

Design the first session so one person can enter a tool and its next obligation without setting up departments, inviting colleagues or connecting a bank. Later, let that person hand the item to a named colleague with the decision history intact. Test the workflow first with an Accra shop supervisor, a technician and the person who pays for the team’s software. Their priorities may differ.

## What the competing products teach us

| Product and first-party evidence | Useful behavior | Design implication for Tool Tracker |
|---|---|---|
| [Torii app owners](https://support.toriihq.com/hc/en-us/articles/10782531198619--App-Owner-Access-For-New-App-Owners) and [contract deadlines](https://support.toriihq.com/hc/en-us/articles/20689856427291-Managing-Auto-Renewal-Contracts) | Owners can review contracts and costs. Auto-renewal terms can produce a cancellation deadline earlier than the end date. | Put the earliest actionable date first. Label it “Decide by”, “Renewal” or “Next payment”. Let a single tool have several agreements. A monthly payment can belong to a yearly commitment. |
| [Rocket Money](https://help.rocketmoney.com/en/articles/2185531-managing-your-bills-and-subscriptions) and [Bobby](https://www.bobbyapp.co/) | Rocket Money combines inferred recurring charges with manual entries on mobile. Bobby emphasizes fixed costs and advance notice. | Keep the same simple add flow on desktop and phone. Support cash, MoMo and an unconnected account. Removing a record must never imply the vendor has cancelled the service. |
| [Snipe-IT custom fields](https://snipe-it.readme.io/v8.3.6/docs/custom-fields) and [license seats](https://snipe-it.readme.io/reference/license-seats-checkin-checkout-put) | Reusable field sets attach to asset models. A seat may be assigned to a user or asset. | Reuse a small form for a family of tools. Keep ownership, seat allocation and subscription payment separate. An assigned seat alone provides no evidence of actual use. |
| [Zoho Expense](https://www.zoho.com/us/expense/help/setting-up-organization/currencies/) | Organizations can set a base currency and use fetched or manually entered conversion rates. | Preserve the source currency. Show separate totals per currency until a documented rate, date and source are available. Every total should open its contributing records. |
| [Airtable forms](https://support.airtable.com/articles/9431794285-building-and-sharing-forms-in-airtable) and [mobile interfaces](https://support.airtable.com/articles/2483653332-mobile-interfaces-in-airtable) | Conditional questions and linked records can shorten mobile forms. Airtable warns that hidden fields can still expose values. | Give form designers a preview with a realistic record. Restrict sensitive data in the response itself before it reaches cards, search, exports or shared views. Test with a second identity. |
| [ODK data collection](https://docs.getodk.org/data-collector-workflows/) and [KoboToolbox repeat groups](https://support.kobotoolbox.org/group_repeat) | A repeated group avoids asking for shared details again. ODK documents navigation and performance costs for large repeats. Kobo exports repeated groups to their own sheets. | Keep a short list of repair parts inside one service record. Give each repeated row a stable identity. Use a linked record when an item needs its own owner, permissions or follow-up. Preserve parent IDs across export. |
| [KoboToolbox browser drafts](https://support.kobotoolbox.org/data_through_webforms.html) | A named draft can be reopened offline. Site-data removal can erase it before submission. | Distinguish “Saved on this device”, “Waiting to sync” and “Confirmed by server”. Show only states the software can prove. Protect local drafts on shared devices and expose a recovery path. |
| [Box File Request](https://support.box.com/hc/en-us/articles/360045304613-Introducing-Box-File-Request) | Contributors can submit evidence and metadata without joining the destination folder. | Explore a DonLoft request for one receipt against one job. The technician should never need access to every invoice. Confirm the contract and access checks before enabling external collection. |

## A finance workflow worth testing

Use an illustrative annual subscription of **GHS 1,200** due on 31 January 2027. If its terms require 30 calendar days’ notice, the cancellation date is 1 January 2027. The owner may need an earlier internal review to account for non-working days. The annual amount contributes **GHS 100** to a normalized monthly estimate. January’s expected cash requirement remains **GHS 1,200** if the subscription renews. Add a separate **USD 20** monthly plan and one unknown quote. Show GHS 100 and USD 20 as separate monthly estimates plus one unpriced item. Record actual payments only with their own date, amount, currency and source.

The supplied expense CSV includes ranges, estimates, percentages and unknown amounts. Keep the original description on import. Show a count of excluded or uncertain amounts. A percentage needs a known base and an estimate needs a visible label. Preserve a blank amount as unknown. Store currency amounts in precise decimal or minor units, and define month-end handling explicitly for future recurring dates.

**Ghana-specific payment boundary.** [Paystack’s Ghana guide](https://paystack.com/docs/v2/gh/payments/channels/mobile-money) describes confirmation on a customer’s phone. Its [recurring payments documentation](https://paystack.com/docs/v2/gh/payments/recurring) says mobile money authorizations cannot be reused. A MoMo payment method on a record therefore gives no authority to charge it again. If a future payment integration is approved, the payment service should [verify the transaction outcome](https://paystack.com/docs/v2/gh/payments/online/verify-payments) and reconcile amount, currency and reference before marking anything settled. Track provider-confirmed payments separately from manually recorded ones. Do not capture PINs, card credentials or bank passwords in custom fields.

## How the experience should differ by device

- **Phone.** Start with the item’s name, next action and owner. Allow a large “Add part” control, with quantity and unit cost on the same screen. Keep a clear way to edit or remove a specific row. On an interrupted attachment, preserve the record and identify which evidence still needs attention.
- **Tablet.** Test entry while the device is held in one hand. Use extra width for a preview of the selected record or running line-item summary. Make every action operable without hover or dragging.
- **Desktop.** Prioritize comparison, filtering, bulk selection and export. Keep the same query and selected workspace across cards and tables. Show dates and amounts in sortable fields, with secondary evidence in details. Confirm the exact affected count before a bulk change.

Follow [WCAG 2.2](https://www.w3.org/TR/WCAG22/) for focus, keyboard control, status announcements and non-drag alternatives. Test empty lists, no search matches, permission failures and interrupted loads separately. A failed query must never produce a zero-spend claim. Browser storage [can be evicted](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria) and [background synchronization](https://developer.mozilla.org/en-US/docs/Web/API/Background_Synchronization_API) has uneven support. Keep foreground retry and explicit local status available.

## Priority and evidence required

| Priority | Decision to test | Evidence of success |
|---|---|---|
| 1 · Frontend review | Can one owner add and find a tool, relate an obligation and work out what needs attention? | Find a similarly named tool beyond the first 100 entries, inspect the right owner and date, change the record, reload and find the change. |
| 2 · Frontend review | Does a configurable record solve a distinct task? | Create a service log on a phone. Enter one repair with three parts, edit the middle row and remove the last. Reopen it and verify row identity, quantities and any displayed totals. |
| 3 · Financial integrity | Can the supervisor explain the amounts without a spreadsheet? | Reconcile the example above against contributing entries. Check blank, zero, range, duplicate, cancelled and annual records. Separate planned costs from paid costs. |
| 4 · Before real collaboration | Can responsibility and evidence survive staff changes? | Change the assigned person, remove the old member’s access, check record and DonLoft permissions independently and reconcile an interrupted attachment. Confirm audit and recovery in a second session. |
| 5 · Later automation | Which manual work is frequent enough to justify integration? | Measure correction rates on imported charges and extracted renewal dates. Require human confirmation before applying uncertain matches. Defer automated charging, vendor cancellation and spend recommendations until consent, evidence and recovery are proven. |

Collect time to first saved record, time to locate the next decision, errors in amount or date interpretation, and the number of staff who can resume a draft without help. Compare the same tasks against the team’s current sheet or message thread. These are proposed pilot measures. No pilot outcomes or commercial prices are assumed.
