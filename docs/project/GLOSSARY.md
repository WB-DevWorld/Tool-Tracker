# Glossary

Words as this project uses them. The words people see on screen follow the [design reference](../../apps/tracker/docs/experience.md).

## Product

| Word | Meaning |
| --- | --- |
| Tool | Software or equipment. Its access type says how it is obtained, not what it costs |
| Subscription | A recurring agreement, with or without a tool |
| Seats | How many people it covers. The cost already includes all of them |
| Period | One billing cycle of a subscription |
| Settlement | Paying toward, or waiving, the current bill |
| Waiver | Closing a bill without paying it |
| Reversal | A new line that cancels an earlier payment line |
| Ledger | All payment lines of one item. Only added to |
| Renewal | Confirming the next period and moving the date |
| Expense | A record with money fields and its own ledger |
| Template | A form. Each published version never changes |
| Record | One filled-in template |
| Revision | One saved state. Its number goes up at each save |
| Featured field | A form field also shown in lists |
| Follow-up | A record's next action: date, repeat, lead time, snooze |
| Approval | A supervisor accepts a submitted record. Its fields are then locked |
| Handover | Passing open work to someone else, with a reason |
| Collection | A named group of items. It holds references, not copies |
| Listed | A collection other members can see |
| Trash | Removed but recoverable. In the API: archived |

## People and places

| Word | Meaning |
| --- | --- |
| Workspace | Where items live. Personal, or an organization's |
| Supervisor, staff, viewer | The three roles ([what each may do](../architecture/API.md#roles)) |
| Branch (product) | A location or unit that limits what staff and viewers see |
| Department | A label on a person or item. Limits nothing |
| Assignee | Who is responsible for an item |
| Owner of a collection | The supervisor who created it |
| The owner | The person who directs this project |

## Building

| Word | Meaning |
| --- | --- |
| The tracker | `apps/tracker`, the current frontend |
| The first app | `apps/web` with `/api/v1`, from November |
| Demonstration build | The tracker with sample data in the browser |
| Real-user build | The tracker with accounts and the API |
| Store | The seam between screens and storage |
| Idempotency key | A code that makes a repeated request take effect once |
| `ETag`, `If-Match` | The revision you read, sent back so that nobody is overwritten |
| Module | A part of the API that owns its tables |
| Stand-in | A small program that imitates an outside service in tests |
| Built, merged, deployed, checked | Four different things. Merged means in `staging`; checked means someone saw it work there |
| Promotion | A pull request from `staging` to `main` |
| Quality gate | The ten questions each pull request answers |

## Other products and services

| Name | What it is to us |
| --- | --- |
| AccessLobby | The shared sign-in service |
| DonLoft | The file service |
| Complicated Storefront | A sister project we share lessons with |
| Dokploy, Traefik | The servers' management tool, and the web entry that holds certificates |
| Better Auth | The library behind our own accounts |

## Number series

`L-` lesson · `TD-` technical decision · `KI-` known issue · `R-` recommendation · `RK-` risk · `EA-` experience finding · `BR-` requirement · `D-` owner's decision · `Q-` open question · `W-` workflow · `G-` gap between intention and code · `Q01` to `Q10` quality gate · `PR` pull request. A number is never reused.
