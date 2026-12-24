# Design background

Where the main ideas came from, before this repository had them. Taken on 24 December 2026 from the owner's project folder: design conversations, two early prototypes, reviews of v0.1 to v0.3 and the recovery audit of 15 December. Those files are private; this page keeps what is useful and safe to publish.

Everything here is HISTORICAL unless it says otherwise. It explains today's design; it does not describe it.

## How the idea grew

| Step | What changed | What is left of it today |
| --- | --- | --- |
| A catalogue of software and subscriptions | The starting point in November | The Tools and Subscriptions lists |
| Two early interface prototypes | Cards, lists, categories and a dashboard, saved in the browser | Design evidence only; no code was taken |
| Expense samples | Real life has uncertain amounts, ranges and unknown dates | An amount can be exact, estimated, a range or unknown |
| Records people design themselves | The owner widened the product to any record a person or organization keeps | Templates, records, repeating rows |
| Files and other products | A brief described a cloud drive. The owner narrowed it: files belong to DonLoft | [Scope](../project/OVERVIEW.md#scope) |

## Ideas that shaped the system

| Idea | Origin | Today |
| --- | --- | --- |
| One application in modules, each owning its tables, with links between modules by ID only | A study of how Medusa is organised | In use and checked by CI ([TD-08 and others](TECHNICAL_DECISIONS.md)) |
| Form values as JSON with stable field IDs, checked against a versioned definition | Comparison of ways to store custom fields. A table for each form was rejected as too rigid | In use ([TD-07](TECHNICAL_DECISIONS.md#td-07-published-forms-never-change)) |
| Refuse to overwrite a newer save | Same discussions | In use ([TD-05](TECHNICAL_DECISIONS.md#td-05-safe-repeats-and-conflict-checks-on-every-write)) |
| Keep a commitment, a payment and a record of a visit apart | The expense samples: a repeating bill is not a repeating row | In use: subscriptions, ledger lines and records are separate |
| History, approval, Trash and backup are four different things | Review of what "undo" means | In use; see [L-017](LESSONS_LEARNED.md#l-017-restore-cannot-undo-history-that-must-not-change) |
| A file keeps its exact version when used as evidence | Study of receipts and approvals | Built, off ([TD-12](TECHNICAL_DECISIONS.md#td-12-files-stay-in-donlofts-care)) |
| A form engine shared with other products | Ecosystem studies | Not done. Not agreed |

## What the 15 December audit found

An audit when the code moved here. It is why several early pull requests exist.

| Finding | What happened |
| --- | --- |
| Any signed-in user could delete a public collection | Fixed 17 December (PR 18) |
| Lists stopped at 100 tools | Paged search added (PR 20) |
| The architecture check did not read the source folders | Fixed; it now has its own test |
| Local and container Node versions differed | Aligned (PR 12) |
| Backups were planned but never proven | Restore rehearsed 23 December. Storage is still missing |

## Advice from that time that proved right

- Finish one complete path before adding a second. We did this per feature, and `staging` stayed usable.
- Try a small pilot with equipment service before promising general forms. **Not done**, and still a good idea (R-03).
- Accept work on evidence, not on how finished it looks ([L-002](LESSONS_LEARNED.md#l-002-a-finished-looking-prototype-can-be-most-of-the-work-still-to-do)).

## Not taken over

Commercial models, prices, quotas, people's names, internal registries and real expense figures stay in the private folder. Nothing in this repository depends on them.

UNKNOWN: who or what ran the daily changes of 15 to 17 December, and what the original November team discussed in its pull requests. The owner or that team could tell.
