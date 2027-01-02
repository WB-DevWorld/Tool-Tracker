# Requirements

What Tool Tracker is supposed to do, whether or not it does so today. This is the business side of the [three sources of truth](../../CLAUDE.md#three-sources-of-truth).

**Only a decision of the owner changes a line here.** If the code differs, the line stays and the difference goes into the [traceability matrix](TRACEABILITY.md). Compiled on 2026-12-31 from the owner's recorded decisions and the product study of 16 December. For the vision, audience and scope see the [overview](OVERVIEW.md).

## How firm each one is

| Word | Meaning |
| --- | --- |
| Owner | The owner said it. The `D-` number is its line in the [decision register](../handoff/DECISION_REGISTER.md) |
| Study | From the [product study](../../apps/tracker/docs/product.md) (`P` numbers), which came with the frontend the owner chose. Not confirmed one by one |
| Team | Our own position, not approved by the owner |

## The product

| No. | It must | Source |
| --- | --- | --- |
| BR-01 | Manage tools, subscriptions, expenses and records whose form people design. Files belong to DonLoft | Owner, D-01 |
| BR-02 | Give real people working pages and features. A feature appears for them only once the server saves it | Owner, D-06, D-10 |
| BR-03 | Offer a personal and a team workspace, with team permissions decided on the server | Owner, D-10 |
| BR-04 | Let someone add a tool, find it again however many there are, change its status and star it | Study, P02 |
| BR-05 | Keep subscriptions with cost per cycle, seats, currency and next renewal. A paused plan leaves the forecast and keeps its history | Study, P03 |
| BR-06 | Record payments that can be trusted. Recording one never moves money or contacts a vendor | Study, P04 |
| BR-07 | Never add currencies together, and show uncertain amounts as uncertain | Study; rule of the [overview](OVERVIEW.md#ground-rules) |
| BR-08 | Let people build a form, save an unfinished draft, and keep older records on the form they were made with | Study, P05 |
| BR-09 | Support approval. Approved fields stay locked, the assigned person may log follow-ups, and a supervisor can reopen with a reason | Owner, D-08 |
| BR-10 | Keep evidence beside an item: attach, open and remove a file without losing the original | Study, P06; Owner, D-01 |
| BR-11 | Let only a collection's owner edit, delete or remove. The owner may switch on adding by others, and comments | Owner, D-09 |
| BR-12 | Show only the title and the tools' names and categories through a collection's link, and let it be withdrawn | Study, P07 |
| BR-13 | Allow recovery and export: Trash and restore, export of a selection, and a backup that says what it lacks | Study, P08 |
| BR-14 | Work on a narrow phone, by keyboard, with a failed save or no connection, and say plainly where data is kept | Study, P09 |
| BR-15 | Remind in the app, and by email for those who want it: per reminder, at most 5 before and 3 after the date, with defaults for the account | Owner, D-12 |
| BR-16 | Not hide file storage or email while their accounts are being arranged | Owner, D-11 |
| BR-17 | Use AccessLobby for sign-in. On the live site it is the only way in, and Tool Tracker shows in its list of apps | Owner, D-18, D-23 |
| BR-18 | Offer AI that only quotes what it was given, that a person confirms, that says it is AI, and that has limits | Owner, D-19 |
| BR-19 | Let people delete their account: 30 days to change their mind, then removal, while shared teams keep the work without the name | Owner, D-29 |
| BR-20 | Have public welcome and security pages in the approved words, unlisted in search engines until the owner decides | Owner, D-28 |
| BR-27 | Let each team belong to an AccessLobby organization, once the live sign-in works. Keep no accounts of its own that are neither a person nor an AI | Owner, D-34 |

## How it is run

| No. | It must | Source |
| --- | --- | --- |
| BR-21 | Be live in January 2027, after the owner's go, with backups that leave the server | Owner, D-17, D-27 |
| BR-22 | Feel fast: a page within 2.5 seconds and an action within about 1 second, measured with several visitors at once | Owner passed this target on, D-31 |
| BR-23 | Stay usable if work pauses at any moment: small tested steps, automatic delivery to staging, a way back | Owner, D-07 |
| BR-24 | Pass the quality standard's ten questions on every change | Owner, D-15 |
| BR-25 | Keep its knowledge complete, true and current without a new audit each time | Owner, D-21, D-32 |
| BR-26 | Stay out of the shops' product cycle. It takes no product requests and holds no goods for sale | Team |

## Not required

Moving money, cancelling with a vendor, bank connections, accounting, stock control, storing files itself, and being a sign-in service for others ([scope](OVERVIEW.md#scope)).

## Not decided

Who the first customers are, what it costs, how long data is kept, and the legal texts. These are [open questions](../handoff/DECISION_REGISTER.md#open-questions), not gaps in the code.
