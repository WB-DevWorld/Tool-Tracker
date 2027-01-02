# Technical decisions

The choices that shape the system, why they were made, and when to reconsider. Release and hosting decisions from November are in [docs/DECISIONS.md](../DECISIONS.md). What the owner approved is in the [decision log](../handoff/DECISIONS_LOG.md). This page does not repeat either.

| No. | Decision | Status |
| --- | --- | --- |
| [TD-01](#td-01-the-tracker-replaces-appsweb-feature-by-feature) | The tracker replaces `apps/web` feature by feature | In progress |
| [TD-02](#td-02-a-static-frontend-with-a-small-server) | Static frontend with a small server | In use |
| [TD-03](#td-03-one-store-interface-two-stores) | One store interface, two stores | In use |
| [TD-04](#td-04-proper-tables-not-one-saved-copy) | Proper tables, not one saved copy | In use |
| [TD-05](#td-05-safe-repeats-and-conflict-checks-on-every-write) | Safe repeats and conflict checks | In use |
| [TD-06](#td-06-payments-are-added-or-reversed-never-edited) | Payments added or reversed, never edited | In use |
| [TD-07](#td-07-published-forms-never-change) | Published forms never change | In use |
| [TD-08](#td-08-permissions-in-one-file-hidden-means-missing) | Permissions in one file | In use |
| [TD-09](#td-09-outside-services-are-off-until-configured) | Outside services off until configured | In use |
| [TD-10](#td-10-staging-fetches-its-own-releases) | Staging fetches its own releases | In use |
| [TD-11](#td-11-accesslobby-beside-the-existing-sign-in) | AccessLobby beside existing sign-in | Built, off |
| [TD-12](#td-12-files-stay-in-donlofts-care) | Files stay in DonLoft's care | In progress |
| [TD-13](#td-13-ai-may-only-quote) | AI may only quote | Built, off |
| [TD-14](#td-14-a-storage-report-before-any-clean-up) | A storage report before any clean-up | On staging since 29 December 2026 |
| [TD-15](#td-15-visitors-are-counted-by-session-first) | Visitors are counted by session first | In use after the next release |
| [TD-16](#td-16-our-own-error-log-without-messages) | Our own error log, without messages | In use after the next release |
| [TD-17](#td-17-one-answer-for-a-whole-workspace) | One answer for a whole workspace | In use after the next release |

## TD-01 The tracker replaces `apps/web` feature by feature

**Why:** the owner chose it (17 December). Its screens cover the product; the old app covers a small part. **Alternatives:** rewrite the old app, or switch over in one step. **Cost:** two frontends and two API versions for a while. **Reconsider:** no. Finish it.

## TD-02 A static frontend with a small server

`apps/tracker` is built to static files and served by [`serve.mjs`](../../apps/tracker/scripts/serve.mjs), which forwards only `/api/auth` and `/api/v2` to the API. **Why:** it kept the prototype's build and offline use, and gives browser and API one origin, so sign-in cookies stay simple. **Cost:** addresses use `#/`, and we must provide compression, limits and visitor addresses ourselves. **Reconsider:** if pages must be found by search engines.

## TD-03 One store interface, two stores

[`store.ts`](../../apps/tracker/lib/store.ts) defines how screens load and save. The demonstration uses the browser; real builds use [`serverStore.ts`](../../apps/tracker/lib/serverStore.ts). **Cost:** the interface assumes everything is loaded at once, which the server store inherits ([KI-04](KNOWN_ISSUES_AND_TECHNICAL_DEBT.md)). **Reconsider:** the load step, when workspaces grow.

## TD-04 Proper tables, not one saved copy

**Alternative:** save each workspace as one document, ready within days. **Why not:** no permissions per item, and two people would overwrite each other. The owner chose tables. It took five days for the screens rather than the weeks we estimated.

## TD-05 Safe repeats and conflict checks on every write

Creating needs an `Idempotency-Key`. Changing needs `If-Match` with the item's revision: missing gives 428, outdated gives 412. Errors use one format, `application/problem+json`. **Why:** a phone that retries must not pay twice or overwrite someone. **Cost:** every client must handle a conflict.

## TD-06 Payments are added or reversed, never edited

Money uses exact decimals. A mistake is corrected by a reversing line ([`ledger.ts`](../../apps/api/src/workspaces/ledger.ts)). Payment and due date move in one transaction. **Why:** history can be trusted. **Cost:** restoring a backup cannot rewind payments.

## TD-07 Published forms never change

Editing a template creates a new version; a record keeps the version it used. The server calculates totals itself and discards hidden fields. **Why:** old records must stay readable, and a total must match its inputs.

## TD-08 Permissions in one file, hidden means missing

[`access.ts`](../../apps/api/src/workspaces/access.ts) decides who sees and who changes. What a person may not see returns 404. **Cost:** protection depends on every query using it; there are no database row rules behind it.

## TD-09 Outside services are off until configured

Email, AI and AccessLobby switch on only when their settings exist, and screens hide what is off. **Why:** code can be merged and reviewed before accounts exist. **Risk:** "built" can sound like "works". None has run against the real service yet.

## TD-10 Staging fetches its own releases

A timer on the server looks for a commit whose CI passed, builds it, checks health and returns to the previous one on failure ([details](../../deploy/staging-server/README.md)). **Alternative:** GitHub connects to the server, which needs a stored server key. **Cost:** building on the server uses its disk, and a failed commit is not retried. Production is deliberately manual ([details](../../deploy/production-server/README.md)).

## TD-11 AccessLobby beside the existing sign-in

Both can run together; password sign-in has its own switch. Accounts are connected only with proof of both, never by matching email. **Why:** no one is locked out while the shared service is proven. **Owner decision pending:** when to turn passwords off. [Plan](../identity/ACCESSLOBBY-SIGN-IN-PLAN.md).

## TD-12 Files stay in DonLoft's care

Tool Tracker will keep a file's identity and exact version, not the file itself. **Alternative:** our own file storage, which was offered at first. **Why:** one place for files across the products, and an approved record keeps pointing at the version that was approved (EA-005).

## TD-13 AI may only quote

The model proposes; code drops any detail whose words are not in the text; a person saves ([`drafts.ts`](../../apps/api/src/workspaces/drafts.ts)). Text is not stored or logged. **Cost:** it will miss things it could have guessed. That is intended.

## TD-14 A storage report before any clean-up

A read-only report decides, with a reason, what could be removed from a shared server, and nothing acts on it yet ([details](../../deploy/storage-report/README.md)). Unknown means protected. **Alternatives:** Docker's own prune commands, which know nothing of owners, deployment locks or versions kept for going back; or buying more disk, which postpones the same problem. **Cost:** it frees nothing by itself. The nine teams on the shared servers chose this report for all of them on 24 December 2026 ([agreement](../operations/SHARED-SERVERS.md)).

## TD-15 Visitors are counted by session first

The tracker's server limits requests to the API by session once the API has accepted it, and by address before that ([limits](../security/SECURITY_AND_PRIVACY.md#limits-for-each-visitor)). **Alternatives:** counting by address alone, which would treat an office as one visitor; a rule in Traefik, which can't tell whether a session is real and lives outside this repository's tests; a shared store for the counts, which one tracker process does not need. **Cost:** the counts are lost at a restart, and the limit for members is high because saving a large import sends one request for each item. Until 28 December opening a workspace needed many too (TD-17).

## TD-16 Our own error log, without messages

Failures go to the app's log and to a table of ours, under a number the person sees ([how to look one up](../operations/OPERATIONS.md#find-an-error-by-its-number)). **Alternatives:** an outside error service, which costs money and receives data about our visitors; the containers' logs alone, which a deploy clears; whole error messages, which hold what people typed. **Cost:** without the message, some faults take a second look: the kind, route and place must be enough. Crashes in the browser come through a route that needs no sign-in, because the first page can crash too; strict forms and ten a minute keep it from being used to fill the log or to store text. **Reconsider:** when someone must be told about new errors without looking.

## TD-17 One answer for a whole workspace

`GET /api/v2/workspaces/{workspaceId}/snapshot` returns everything one member may see in a workspace, read at one point in time. Its `ETag` is made from the content, so a page that comes back to the front asks "still this?" and gets an empty 304. VERIFIED on 28 December 2026 with 500 tools and 500 subscriptions, on a simulated slow phone against a local server: opening went from 527 requests, 777 KB and 16.1 seconds to 5 requests, 45 KB and 1.0 second; returning to the page went from 525 requests to 3.

**Alternatives:** one request for all payments, which still leaves about twenty and lets the answers disagree with each other; a counter raised by each change, which is cheaper to check but wrong as soon as one change forgets to raise it, and the answer also depends on roles, names and stars; sending only the changed items, which needs a record of deletions. **Cost:** the server still reads the workspace from the database for every check, and any change sends the whole answer again. **Trap:** Express answers 304 by itself, but not when the request says `Cache-Control: no-cache`, which browsers and Node's `fetch` both add to uncached requests. The controller therefore compares the tags itself.

## TD-18 The first page first, the rest after

The page that opens downloads only what it shows. Every other part (`later()` in `apps/tracker/components/later.tsx`) is a file of its own, fetched once the first page is up, so it is there when someone goes to it. Its styles still load with the page: their order decides which rule wins, and styles that arrive late move the page under people's fingers. VERIFIED on 31 December 2026: compressed scripts, styles and page went from 322 KB to 261 KB, and with nothing kept on a simulated slow phone the workspace showed about half a second sooner.

**Alternatives:** loading each part when it is opened, which makes every first visit to a view wait and breaks a page that stays open across a release; a page built on the server, which needs another way of hosting. **Trap:** an import of one small value from a big part, such as a storage key, pulls the whole part back into the first page. `check-offline.mjs` fails when the first page grows past its budget.
