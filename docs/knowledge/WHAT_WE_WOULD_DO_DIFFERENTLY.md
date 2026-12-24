# What we would do differently

If the project started again tomorrow with the same goal. Everything here is a **recommendation** drawn from the [history](PROJECT_HISTORY.md) and [lessons](LESSONS_LEARNED.md).

## The short version

1. Settle which frontend is the product, and list what only the owner can provide, on day one.
2. Put a nearly empty app on the real staging server, on its real domain name, before building features.
3. Share one set of business rules between browser and server.
4. Keep the owner's rules as tests that survive a rewrite.
5. Try each outside service for real, early, with one small call.
6. Walk every journey as a stranger, a new account and each role before saying "ready".
7. Let the server deploy itself from the first week.

## Order of work

| Step | What we did | What we would do | Why |
| --- | --- | --- | --- |
| 1 | Built a catalogue, then found that a separate prototype was the product | Agree the product and its main journeys first, in one page | `apps/web` and `/api/v1` are now to be retired, and are still being maintained |
| 2 | Asked for the server, domain, email, backup storage and registrations one by one | One list on day one, with lead times | Four of them were still missing three days before launch |
| 3 | First real deployment on 21 December, after about 30 merged pull requests | Deploy sign-in and one screen first | A name clash, a blank page for visitors and an oversized download appeared only on the real server |
| 4 | Used a temporary host name | Get the real test domain first | The sign-in service cannot verify a temporary one |
| 5 | Drafted the API contract before the final frontend existed | Draft it from the screens being built, one slice ahead | Tables were widened within hours of being created |
| 6 | Built nearly all features, then reviewed for launch | A short launch review every week | Shared sign-in limits and sample profiles had been there for days |

## Architecture

- **Would keep:** one API divided into modules, PostgreSQL, additive migrations, the storage seam, switches per feature, append-only payments, revisions on every change.
- **One shared rules package.** Billing, visibility and field calculation would live in `packages/rules`, used by both the tracker and the API. *Benefit:* a rule changes in one place.
- **Types generated from the contract.** We hand-wrote both sides. Generated types would have exposed the mismatches in section 5 of the history while compiling.
- **Load what the screen needs.** The server store loads every item at the start because the prototype did. We would page from the first server-backed screen.
- **A second line of defence between teams.** Separation between workspaces is enforced in application code. We would consider database row-level rules from the start; adding them later touches every query.
- **Smaller screen files.** Five tracker or API files are over 1,300 lines. We would split by journey when connecting each to the server, because each was being opened anyway.

## Delivery

- **Fewer, faster required checks.** Skip image builds and database tests when only documents change, while still reporting success to the branch rule.
- **A merge queue** instead of auto-merge with an "up to date" rule.
- **Each quality rule required, or called advice.** Not in between.
- **Daily promotion** from `staging` to `main`.
- **A smaller November pipeline.** The first release path had signed manifests, provenance checks and guarded commands before the app had users. **Conclusion:** careful work, but much of it is tied to one hosting tool and is not used by the new stack. We would begin with CI, a script that deploys and goes back, and a tested backup.

## Testing

- An automated browser journey in CI for: sign up, add a subscription, pay part, reload, sign out. Our walk-throughs were done by hand and are not repeated on each change.
- The same example table run against browser and server rules.
- An automatic accessibility check on each main screen.
- A two-account test for every new list, total, export and link.

## Working with the owner

- Show the running product weekly. Written reports hid that nothing was visible until 21 December.
- Ask about direction before filling a gap ([L-075](LESSONS_LEARNED.md#l-075-decide-direction-before-building-the-stopgap)).
- Give estimates as a range and say what is not included. "Several weeks" became five days for the screens, while the outside services, which we did not mention, became the real limit.

## What we would do exactly the same

Read-only review before touching code. One small reversible change per pull request, each with its way back written down. Real server tables instead of a saved copy. Nothing shown to real users until it saves. Outside services built switched off. Rehearsing the restore. Saying "merged" when it was only merged.
