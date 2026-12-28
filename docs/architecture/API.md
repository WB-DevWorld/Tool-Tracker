# API

The HTTP interface of `apps/api`, checked against the code at `7c3330a` on 2026-12-24. CI fails when a route is missing from this page or listed here without existing ([documentation maintenance](../../DOCUMENTATION_MAINTENANCE.md)).

There are two versions. `/api/v2` serves the tracker and is where new work goes. `/api/v1` serves the first app and gets no new features. Request and response bodies are defined in [`dto.ts`](../../apps/api/src/workspaces/dto.ts) and the services beside it.

**Do not build against [`openapi.json`](../../apps/tracker/docs/openapi.json).** It is the draft from before the server existed. 23 working `/api/v2` operations are missing from it and 11 operations in it were never built ([KI-23](../knowledge/KNOWN_ISSUES_AND_TECHNICAL_DEBT.md)). This is not a public API: nobody outside this repository should depend on it yet.

## Rules every `/api/v2` route follows

| Subject | Rule |
| --- | --- |
| Session | Sign in through `/api/auth/*` (Better Auth). The cookie identifies the person. Only the shared-collection, health and browser error routes work without one |
| Permission | Checked on the server for every request. Something you may not see answers 404, like something that does not exist |
| Creating | Send `Idempotency-Key` with a new UUID. Repeating the same request returns the first result; the same key with different content answers 409 |
| Changing | Send `If-Match` with the quoted revision you read, such as `"5"`. The response carries the new one in `ETag` |
| Lists | `limit` (40 by default, 100 at most) and `cursor`. Take `nextCursor` from the answer and send it back unchanged. It belongs to one list with one set of filters |
| Unknown fields | Refused, not ignored |
| Money | Decimal text with a three-letter currency, never a floating-point number. A payment uses the currency of its subscription |
| Text | The zero character and half of a two-part character are refused: 422 in a body, 400 in an address |
| Size | 64 KB for JSON, 10 MB for a file |
| Time | The tracker's server gives up after 30 seconds, or 5 minutes for files |

## Errors

Errors are `application/problem+json` with `type`, `title`, `status`, `code`, `requestId` and `retryable`, and `errors` for single fields. Check `code`, not the text.

| Status | Usual code | Meaning | What a client does |
| --- | --- | --- | --- |
| 400 | `INVALID_REQUEST`, `IDEMPOTENCY_KEY_REQUIRED`, `INVALID_IF_MATCH` | Badly formed | Fix the client |
| 401 | `UNAUTHENTICATED` | No session | Sign in |
| 403 | `FORBIDDEN`, `ASSIGNED_ELSEWHERE` | The role does not allow it | Explain; do not retry |
| 404 | `NOT_FOUND` | Missing or hidden | Say it is unavailable |
| 409 | `CONFLICT`, `NOT_ARCHIVED` and others | Clashes with the item's state | Show the title |
| 412 | `STALE_REVISION` | Someone saved first | Reload, show both, keep what was typed |
| 413 | `TOO_LARGE` | Over the size limit | Say the limit |
| 422 | `VALIDATION_FAILED` | A field is wrong | Point at the field in `errors` |
| 428 | `PRECONDITION_REQUIRED` | `If-Match` missing | Fix the client |
| 500 | `INTERNAL_ERROR` | A fault of ours | Say so, with the error number |
| 429 | `RATE_LIMITED` | Too many requests in a minute ([limits](../security/SECURITY_AND_PRIVACY.md#limits-for-each-visitor)) | Wait as long as `Retry-After` says, keep what was typed |

**Error numbers.** When the app itself failed, the answer also has `X-Error-Number`, nine digits such as `482-109-375`, and the tracker shows it. It is the same as `requestId`, and [operations](../operations/OPERATIONS.md#find-an-error-by-its-number) says how to look it up. That covers every 5xx, the 400 and 428 answers that only a fault in the tracker can cause, and errors the sign-in library writes down. Other refusals have a `requestId` but are not kept: their `code` says it all. `/api/auth` and `/api/v1` answers have the header only.

`/api/v1` uses the framework's own error format.

## Roles

| Role | Sees | Changes |
| --- | --- | --- |
| Supervisor | Everything in the workspace | Everything, members, templates, and approvals |
| Staff | Items in no branch and in their own | Unassigned items and their own |
| Viewer | The same as staff | Nothing |

A collection adds its own rule: the supervisor who created it owns it ([decision](../handoff/DECISIONS_LOG.md)). The rules are in [`access.ts`](../../apps/api/src/workspaces/access.ts) and [`collections.service.ts`](../../apps/api/src/workspaces/collections.service.ts).

## Sign-in

`/api/auth/*` is provided by Better Auth, for example `sign-up/email`, `sign-in/email`, `sign-out` and `get-session`. Our own additions are under `/api/auth/accesslobby/`: `options`, `sign-in`, `callback`, `sign-out` and `disconnect` ([how it works](../identity/ACCESSLOBBY-SIGN-IN-PLAN.md#how-it-works)).

## Routes

### Workspaces and people

| Method | Path | What it does |
| --- | --- | --- |
| GET | `/api/v2/health` | For monitoring from outside: 200 when the database answers too, 503 when it fails or takes over 3 seconds. No sign-in |
| POST | `/api/v2/browser-errors` | A crash of the page: `kind`, `view` and up to five `places` in our own files, each in a strict form. Answers 204 with `X-Error-Number`; 429 after ten in a minute from everyone together. No sign-in |
| POST | `/api/v2/invitations/accept` | Join with a link |
| GET | `/api/v2/workspaces` | Your workspaces. Creates your personal one on first use |
| POST | `/api/v2/workspaces` | Start an organization workspace |
| GET | `/api/v2/workspaces/{workspaceId}/activity` | What changed, newest first |
| POST | `/api/v2/workspaces/{workspaceId}/archive` | Move up to a page of items to Trash, or restore them, all or nothing |
| PUT | `/api/v2/workspaces/{workspaceId}/branches` | Replace the branch list. Supervisors |
| PUT | `/api/v2/workspaces/{workspaceId}/favorites` | Star or unstar an item for yourself |
| GET | `/api/v2/workspaces/{workspaceId}/invitations` | Pending invitations. Supervisors |
| POST | `/api/v2/workspaces/{workspaceId}/invitations` | Create a join link, shown once. Supervisors |
| DELETE | `/api/v2/workspaces/{workspaceId}/invitations/{invitationId}` | Cancel a link. Supervisors |
| GET | `/api/v2/workspaces/{workspaceId}/members` | Members |
| DELETE | `/api/v2/workspaces/{workspaceId}/members/{userId}` | Remove a member or leave. `handTo` names who takes the open work |
| PATCH | `/api/v2/workspaces/{workspaceId}/members/{userId}` | Change role, branch or department. Supervisors |
| GET | `/api/v2/workspaces/{workspaceId}/options` | Category and department names on the items you can see |
| GET | `/api/v2/workspaces/{workspaceId}/snapshot` | Everything you may see in the workspace, in one answer without pages. Send its `ETag` back in `If-None-Match` and you get an empty 304 while nothing changed |
| GET | `/api/v2/workspaces/{workspaceId}/overview` | Totals by currency, upcoming and overdue |

### Tools

| Method | Path | What it does |
| --- | --- | --- |
| GET | `/api/v2/workspaces/{workspaceId}/tools` | List, search and page |
| POST | `/api/v2/workspaces/{workspaceId}/tools` | Add a tool |
| DELETE | `/api/v2/workspaces/{workspaceId}/tools/{toolId}` | Delete for good, from Trash |
| GET | `/api/v2/workspaces/{workspaceId}/tools/{toolId}` | Read one |
| PUT | `/api/v2/workspaces/{workspaceId}/tools/{toolId}` | Replace its editable details |

### Subscriptions and payments

| Method | Path | What it does |
| --- | --- | --- |
| GET | `/api/v2/workspaces/{workspaceId}/subscriptions` | List, search and page |
| POST | `/api/v2/workspaces/{workspaceId}/subscriptions` | Add a subscription |
| DELETE | `/api/v2/workspaces/{workspaceId}/subscriptions/{subscriptionId}` | Delete for good, from Trash |
| GET | `/api/v2/workspaces/{workspaceId}/subscriptions/{subscriptionId}` | Read one |
| PUT | `/api/v2/workspaces/{workspaceId}/subscriptions/{subscriptionId}` | Replace its editable details |
| GET | `/api/v2/workspaces/{workspaceId}/subscriptions/{subscriptionId}/payments` | Payment history |
| POST | `/api/v2/workspaces/{workspaceId}/subscriptions/{subscriptionId}/payments` | Record a payment without settling a period |
| POST | `/api/v2/workspaces/{workspaceId}/subscriptions/{subscriptionId}/payments/{paymentId}/reversals` | Undo a line by adding its reverse |
| GET | `/api/v2/workspaces/{workspaceId}/subscriptions/{subscriptionId}/renewals` | Confirmed periods |
| POST | `/api/v2/workspaces/{workspaceId}/subscriptions/{subscriptionId}/renewals` | Confirm a renewal and move the date |
| POST | `/api/v2/workspaces/{workspaceId}/subscriptions/{subscriptionId}/settlements` | Pay toward, or waive, the current bill |

A subscription also takes `cancelBy` (on or before `renewal`), `trialEnds` and `autoRenew`. Leaving one out of a `PUT` keeps it, and `null` clears it. A kept `cancelBy` moves with the renewal date.

### Templates and records

| Method | Path | What it does |
| --- | --- | --- |
| GET | `/api/v2/workspaces/{workspaceId}/records` | List, search and page. `?review=Submitted` is the approval queue |
| POST | `/api/v2/workspaces/{workspaceId}/records` | Add a record |
| DELETE | `/api/v2/workspaces/{workspaceId}/records/{recordId}` | Delete for good, from Trash |
| GET | `/api/v2/workspaces/{workspaceId}/records/{recordId}` | Read one |
| PUT | `/api/v2/workspaces/{workspaceId}/records/{recordId}` | Save. Adds a revision |
| GET | `/api/v2/workspaces/{workspaceId}/records/{recordId}/payments` | An expense's payment history |
| POST | `/api/v2/workspaces/{workspaceId}/records/{recordId}/payments/{paymentId}/reversals` | Undo the latest line |
| POST | `/api/v2/workspaces/{workspaceId}/records/{recordId}/reviews` | Submit, approve, return or reopen |
| GET | `/api/v2/workspaces/{workspaceId}/records/{recordId}/revisions` | Earlier versions |
| POST | `/api/v2/workspaces/{workspaceId}/records/{recordId}/settlements` | Pay toward, or waive, the current bill |
| GET | `/api/v2/workspaces/{workspaceId}/templates` | List. `?archived=true` for archived ones |
| POST | `/api/v2/workspaces/{workspaceId}/templates` | Publish a new form. Supervisors |
| GET | `/api/v2/workspaces/{workspaceId}/templates/{templateId}` | Latest version |
| PUT | `/api/v2/workspaces/{workspaceId}/templates/{templateId}/archived` | Archive or restore. Supervisors |
| POST | `/api/v2/workspaces/{workspaceId}/templates/{templateId}/versions` | Publish a new version |
| GET | `/api/v2/workspaces/{workspaceId}/templates/{templateId}/versions/{version}` | One version |

### Collections

| Method | Path | What it does |
| --- | --- | --- |
| GET | `/api/v2/shared-collections/{token}` | What a share link shows. No sign-in |
| GET | `/api/v2/workspaces/{workspaceId}/collections` | Collections you can see |
| POST | `/api/v2/workspaces/{workspaceId}/collections` | Create. Supervisors |
| DELETE | `/api/v2/workspaces/{workspaceId}/collections/{collectionId}` | Delete the group, never its items. Its owner |
| GET | `/api/v2/workspaces/{workspaceId}/collections/{collectionId}` | Read one |
| PUT | `/api/v2/workspaces/{workspaceId}/collections/{collectionId}` | Change name, color, listing and switches. Its owner |
| GET | `/api/v2/workspaces/{workspaceId}/collections/{collectionId}/comments` | Comments |
| POST | `/api/v2/workspaces/{workspaceId}/collections/{collectionId}/comments` | Comment, when the owner allows it |
| DELETE | `/api/v2/workspaces/{workspaceId}/collections/{collectionId}/comments/{commentId}` | Delete your own, or any as the owner |
| PUT | `/api/v2/workspaces/{workspaceId}/collections/{collectionId}/items` | Add or remove one item. Removing: its owner |
| PUT | `/api/v2/workspaces/{workspaceId}/collections/{collectionId}/share` | Set or clear the read-only link. Its owner |

### Files, reminders and drafts

| Method | Path | What it does |
| --- | --- | --- |
| GET | `/api/v2/me/deletion` | Your request to delete your account, if any, and teams to hand over first |
| PUT | `/api/v2/me/deletion` | Ask. Asking again keeps the first date. 409 `LAST_SUPERVISOR` while a team with other members has no other supervisor |
| DELETE | `/api/v2/me/deletion` | Change your mind |
| GET | `/api/v2/me/drafts` | Whether Fill from text is on |
| GET | `/api/v2/me/reminder-emails` | Your default reminder days |
| PUT | `/api/v2/me/reminder-emails` | Change them |
| GET | `/api/v2/workspaces/{workspaceId}/attachments` | Files on one item |
| POST | `/api/v2/workspaces/{workspaceId}/attachments` | Add a file. The body is the file, 10 MB at most |
| DELETE | `/api/v2/workspaces/{workspaceId}/attachments/{attachmentId}` | Remove |
| GET | `/api/v2/workspaces/{workspaceId}/attachments/{attachmentId}/content` | Download |
| POST | `/api/v2/workspaces/{workspaceId}/drafts` | Turn pasted text into a draft. Saves nothing. Editors |
| GET | `/api/v2/workspaces/{workspaceId}/reminder-emails` | Your choices for single reminders |
| PUT | `/api/v2/workspaces/{workspaceId}/reminder-emails/{kind}/{targetId}` | Default, off or your own days for one reminder |

### The first app: `/api/v1`

| Method | Path | What it does |
| --- | --- | --- |
| GET | `/` | Fixed greeting from the framework |
| GET | `/api/v1/categories` | Categories |
| GET | `/api/v1/collections` | Your collections |
| POST | `/api/v1/collections` | Create |
| DELETE | `/api/v1/collections/{id}` | Delete. Owner |
| GET | `/api/v1/collections/{id}` | Read |
| PATCH | `/api/v1/collections/{id}` | Change. Owner |
| GET | `/api/v1/collections/{id}/comments` | Comments |
| POST | `/api/v1/collections/{id}/comments` | Comment |
| DELETE | `/api/v1/collections/{id}/comments/{commentId}` | Delete a comment |
| GET | `/api/v1/collections/{id}/tools` | Its tools |
| POST | `/api/v1/collections/{id}/tools` | Add a tool |
| DELETE | `/api/v1/collections/{id}/tools/{toolId}` | Remove a tool. Owner |
| GET | `/api/v1/health` | The process answers. Does not test the database. No sign-in |
| GET | `/api/v1/public-collections` | Public collections |
| GET | `/api/v1/public-collections/{id}` | Read one |
| GET | `/api/v1/public-collections/{id}/tools` | Its tools, limited details |
| GET | `/api/v1/session` | Who is signed in |
| GET | `/api/v1/tags` | Department tags |
| GET | `/api/v1/tools` | Your newest 100 tools |
| POST | `/api/v1/tools` | Add |
| GET | `/api/v1/tools/search` | All your tools, paged |
| DELETE | `/api/v1/tools/{id}` | Delete |
| GET | `/api/v1/tools/{id}` | Read |
| PATCH | `/api/v1/tools/{id}` | Change |
