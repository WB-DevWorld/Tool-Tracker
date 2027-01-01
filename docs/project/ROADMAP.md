# Roadmap

The order in which we expect to work, and what each step waits for. Single tasks are in the [queue](../handoff/QUEUE.md); reasons are in the [recommendations](../knowledge/RECOMMENDATIONS.md). Written 2026-12-24, checked 2026-12-31. The order we suggest for known gaps is in [reconciliation](RECONCILIATION.md#order-of-work). Everything after "Launch" is RECOMMENDED: the owner has agreed to the direction, not to the dates or the order.

| Stage | What | Waits for | Done when |
| --- | --- | --- | --- |
| **1. Launch** (January 2027, set by the owner on 28 December; first planned for 26 December 2026) | Production install of what is on `main` | The owner: address, backup storage, go for a commit. Others: their turn on the shared server | A person signs up on the production address, and a backup has left the server |
| **2. Switch on what is built** | AccessLobby, then email, then attachments, then Fill from text. Each on staging first | The owner: registration, accounts, key and spending limit. DonLoft has no production yet | Each has worked against the real service (R-02) |
| **3. Learn from real use** | Watch newcomers; alarms; monthly test restore; speed measured | Launch | We know where people stop, and hear of a failure before they tell us (R-03, R-16) |
| **4. Make mistakes harder** | Second-workspace tests on every route, shared rules, more browser journeys, contract from code | Nothing | R-04, R-05, R-07 and R-17 are closed |
| **5. Leave the first app behind** | Decide about its data, then remove `apps/web`, `/api/v1` and their release path | The owner's decision on the data | One frontend, one API, one way to release (R-06) |
| **6. Grow** | Load on demand, counters in the database, a second copy of the API, database row rules | Signs of need, not dates | See the thresholds in the recommendations |

## Ideas not planned

Collected from the first-visit check and earlier design work. Nobody has agreed to them.

- Hiding filters on empty lists, and reviews of unused seats. (A shorter first form, and a last day to cancel, were built on 28 December.)
- File fields in forms, file shares, and files in backups.
- AI spending history with a monthly budget.
- Exchanging data with other products beyond sign-in and files.

## Changing this page

Move a stage when the owner decides, and write the decision in the [log](../handoff/DECISIONS_LOG.md) first.
