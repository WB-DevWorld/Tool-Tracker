# Tool Tracker engineering and operations guide

16 December 2026 · Frontend evaluation · Proposed API 2.0.0-draft.1

**Product boundary.** The owner clarified that Tool Tracker manages tools, subscriptions and configurable records. DonLoft handles files. Tracker owns what an attachment means, which business revision it supports and who may see it in that context. DonLoft is the intended custodian of the bytes. The [integration map](ecosystem.md) separates intended relationships from verified contracts.

**Approval boundary.** The review uses local sample data. No NestJS service, database changes, identity cutover, real file transfer, payment processing or external delivery is included. The proposed [OpenAPI contract](openapi.json) is for design review. It does not describe the existing WB API or claim new endpoints on any peer.

## Run and understand the frontend

Use Node 24 and the included npm lockfile in the independent preview directory. The existing WB monorepo retains its own root pnpm workflow.

```sh
npm ci
npm run typecheck
npm test
npm run build
npm run preview
```

| Component | What to expect in this build |
|---|---|
| Next.js, React and TypeScript | The exported app runs independently of the existing WB service. `lib/tracker.ts` defines the review model. `lib/catalog.ts` supplies sample entries and calculations. Sample prices, seats, dates and payment events are fictional. |
| Local persistence | `lib/model.ts` stores the catalog and file state in IndexedDB. The write transaction compares the whole-state revision, so two tabs with stale data cannot both commit. Reload when another tab has written. This design can serialize unrelated edits and does not scale to an organization. |
| Personal and team context | The two sample workspaces separate the views on the same browser profile. A demo sign-out does not erase the data. Anyone with the profile can reopen it. Use synthetic records and files only. |
| Configurable records | Each record carries a copy of its template. Values use string or boolean scalars and arrays of objects for repeating groups. A production API should add immutable template references, stable row IDs and server validation. |
| Subscriptions | Costs and payment amounts are JavaScript numbers in the review. Calendar dates use the device’s local day. The production proposal uses decimal amounts and a workspace time zone. No bank, vendor or payment account is accessed. |
| DonLoft demonstration | The file view simulates custody. User files use browser Blobs and samples use same-origin URLs. The local limits are 32 MiB per file and 128 MiB per workspace, including retained versions and trash. Actual available space may be smaller. These are evaluation limits only. |
| Sharing and recovery | A local collection link displays its title and the names and categories of associated tools. File links separately demonstrate version pinning. Both depend on the same browser profile. They do not deliver invitations or enforce server permissions. Save independent copies of anything worth keeping before clearing site data. |

For private review hosting, serve the contents of `out/` at the root of a dedicated HTTPS origin. Keep the worker, manifest, icons, fonts, logos, samples and hashed assets on that origin. Revalidate HTML and the worker on every visit. Cache immutable hashed bundles for longer. Verify first load, offline reload, a second tab, update and rollback on the actual host. Authentication redirects or worker restrictions can change offline behavior. The static asset cache and browser-local records are separate. Neither is a backup.

## Proposed architecture after approval

Extend the existing NestJS modular monolith behind an explicit API version. Keep a single PostgreSQL deployment initially. Within a module use relational constraints. Across modules use stable scalar references, typed application calls and explicit events. No service writes directly to another peer’s database.

| Domain | Owns | Critical boundary |
|---|---|---|
| Identity and workspace | Local profile mapping, workspace roles and resource permissions | Qualify AccessLobby for identity and membership. Keep the catalog’s Better Auth sign-in working until a reversible linking trial passes. |
| Catalog | Tools, descriptions, websites, categories, tags and access type | Free, Licensed and Subscription classify access. A tool with Subscription access has no inferred price, payment or renewal. |
| Subscriptions | Agreements, plan, schedule, quantity, expected cost, renewal events and manual payment history | A subscription can stand alone or point to one tool in the same workspace. One tool may have several agreements. Tracker never charges or cancels a vendor service by updating a record. |
| Records | Versioned templates, validation, stored values, ordered repeating groups and immutable record revisions | Check overlap with FieldForms and FieldWorks before building a shared form engine. Keep payment events and other unbounded histories outside repeating groups. |
| Collections | Membership, display order, visibility and approved shared projections | Adding an item leaves ownership and file rights unchanged. Deleting a collection must preserve the tools, subscriptions and records. |
| Evidence | One permission-checked use of one immutable DonLoft revision on one Tracker resource revision | Do not store permanent public URLs, provider credentials or binary contents in business tables. |
| Reporting and jobs | Authorized totals, pending work, audit and delivery receipts | Compute totals before pagination, once per source entry. A missing service gives an unavailable result, never a false zero. Deduplicate jobs by event ID. |

### Authorization and tenant isolation

1. Resolve the authenticated person and eligible acting context on the server. Check selected workspace, current membership and role on every operation, including downloads, search, exports and counts. Do not accept an actor ID from the client as authority. Link existing identities only after proof of control of both sessions.
2. Scope resource access independently. A workspace steward may manage templates and membership. A record editor may change approved fields. Recording a payment or reversal requires a separate permission. A viewer can see only the authorized fields. Creating a share requires permission for both the collection and each disclosed tool. No role gains access to prior private entries automatically.
3. On context changes clear results, selection, previews and pending reads. Partition persisted drafts by actor and workspace. Revalidate offline actions on reconnect. When authority cannot be verified, hold the action and explain the retry path.
4. Keep public disclosure disabled for real accounts pending approval. If approved, share only selected tool names and categories plus an explicitly reviewed collection title. Freeze the approved projection and withdraw changed or removed entries until reviewed again. No notes, URLs, IDs, departments, prices, other entry types, attachments or counts of hidden entries may leak. Expiry, revocation and deletion must take effect on the next access. Use the same generic unavailable response for inaccessible and unknown targets.

## Application contract

The draft contains **49 operations on 33 paths**, with 55 schema components. The proposal reserves `/api/v2` to keep separate from the existing `/api/v1` catalog. Except for workspace listing and limited link redemption, routes below are relative to `/api/v2/workspaces/{workspaceId}`. Read the JSON file for request and response bodies, headers, parameters, status codes and examples.

| Journey | Calls and expected behavior |
|---|---|
| Select context | `GET /api/v2/workspaces` lists eligible contexts. `GET /options` returns permitted category and department labels. Resolve labels against the authorized local catalog and retain stable internal IDs. |
| Find and edit | `GET` and `POST` on `/tools`, `/subscriptions`, `/records` and `/collections` list or create entries. `GET` and `PUT` on the individual resource read and replace editable fields. Preserve historical events, file relationships and collections independently of form edits. |
| Review spending | `GET /overview?asOf=2026-12-16&until=2026-12-31` returns full authorized counts, current monthly equivalents, upcoming and overdue counts, payments and reversals by currency and month. This is a current-state report with a date window, not an accounting statement. |
| Record actuals | `GET` or `POST /subscriptions/{subscriptionId}/payments` lists or logs actual payments. `POST …/payments/{paymentId}/reversals` appends one compensating entry with a reason. No processor request follows. |
| Confirm renewal | `GET` or `POST …/renewals` lists or confirms occurrences. Verify the expected due date and revision. Advance one period. Optionally create a payment or link an existing one. Reject both options together. |
| Maintain a form | `POST /templates` publishes version one. Read the latest definition or `GET /templates/{templateId}/versions/{version}`. `POST …/versions` appends a definition. Read `GET /records/{recordId}/revisions` for prior values and their original schema references. |
| Organize | `PUT /favorites` changes a personal mark. `GET /activity` lists permitted events. `POST /archive` archives or restores a bounded selection atomically. Reject stale, mixed-tenant or restricted selections. |
| Group and share | `GET` and `PUT /collections/{collectionId}/members` expose or replace the authorized grouping. Require complete membership visibility before replacement. `DELETE` on a collection archives only that grouping. Issue or revoke a limited projection under `…/shares`. `POST /api/v2/shared-collections/resolve` exchanges a secret for the explicitly approved fields. |
| Attach evidence | `POST /attachments` consumes an authorized picker selection. A new upload can use `POST /transfers` and the part workflow below. `GET /attachments` lists authorized uses for one target. `GET …/{attachmentId}/content` streams an allowed preview or download. `DELETE …/{attachmentId}` withdraws one use. |

Use opaque cursors bound to actor, workspace, filters, order and snapshot. Break sort ties by immutable ID. Recheck permissions on every page. If an earlier snapshot no longer applies, require a fresh search. Prove complete coverage with 101 and 250 items, overlapping tags and two collections containing the same resource.

### Example A · A subscription without a tool

A business phone service costs GHS 250 for three seats together. It renews monthly on the 31st. Create the following body at `POST /subscriptions`.

```json
{
  "name": "Dispatch phone service",
  "category": "Utilities",
  "department": "Operations",
  "toolId": null,
  "status": "Active",
  "cost": { "amount": "250.00", "currency": "GHS" },
  "cycle": "Monthly",
  "renewal": "2027-01-31",
  "plan": "Business",
  "seats": 3
}
```

The expected monthly total is GHS 250. Do not multiply it by seats. With the latest subscription revision, confirm this one occurrence through `POST …/renewals` and submit the following body only if the payment was actually recorded.

```json
{
  "expectedDue": "2027-01-31",
  "payment": {
    "date": "2027-01-30",
    "amount": { "amount": "250.00", "currency": "GHS" },
    "note": "Receipt entered by branch manager"
  }
}
```

Commit one renewal, one payment and the schedule change in a single transaction. The next two dates are 28 February and 31 March 2027. Preserve the original anchor day after a short month. Updating the schedule explicitly may set a new anchor. Weekly commitments advance by seven calendar days. A paused or cancelled agreement stays out of active projections and keeps its earlier payments. A payment on its own need not advance the schedule.

For normalized monthly estimates, multiply weekly cost by 52/12, divide quarterly by 3 and annual by 12. Sum decimal values within each currency before display rounding. Track actual payments and reversals by their own dates and currencies. A GHS 1,200 annual plan contributes GHS 100 to the estimate and still requires GHS 1,200 at renewal. No currency conversion is assumed. Preserve uncertainty such as a missing quote in a draft expense record until validated. Never turn a missing amount into a zero-cost agreement.

### Example B · A configurable service record

Create the following reusable definition with `POST /templates`.

```json
{
  "name": "Service visit",
  "fields": [
    { "id": "technician", "label": "Technician", "kind": "text", "required": true },
    {
      "id": "parts", "label": "Materials", "kind": "group", "required": false,
      "children": [
        { "id": "item", "label": "Part", "kind": "text", "required": true },
        { "id": "qty", "label": "Quantity", "kind": "number", "required": true }
      ]
    }
  ]
}
```

Use the returned template ID and version on `POST /records`. The UUIDs below are illustrative.

```json
{
  "name": "Osu branch · December service",
  "category": "Maintenance",
  "department": "Operations",
  "templateId": "059d5197-294a-4457-b301-f60f18f8eef9",
  "templateVersion": 1,
  "status": "Complete",
  "values": {
    "technician": "Abena",
    "parts": [
      { "rowId": "42c914ec-c488-458d-87af-dad51848507e", "values": { "item": "Filter", "qty": "2" } }
    ]
  }
}
```

Keep field IDs stable across label changes. Use a distinct row ID on each repeated item so reordering retains the right values. One level of repetition is permitted. The draft limits are 100 fields, 25 columns per group and 100 rows per group, subject to an overall request size limit. These proposed server bounds require usability and performance tests.

Accept text, numeric strings, calendar dates, booleans, allowed choices and bounded groups. At write time resolve the exact definition in the same workspace. Reject duplicate identifiers, unknown keys, invalid types, unsupported choice values and nested groups. Omitted fields in a draft can remain incomplete. Complete entries must pass every required rule. A checkbox set to false is a supplied value. Reject client-defined scripts and executable formulas. Keep old records on their original version. For an incompatible edit require a separate migration preview with retained originals, conversion errors and explicit approval.

### File custody and interruption

Use the same permission test for an existing DonLoft selection and a local upload. Resolve one workspace, one authorized resource revision and one use. Prefer a validated selection bound to that purpose. Do not accept an arbitrary file URL. The route names in the proposal belong to Tracker. The exact DonLoft protocol still needs qualification.

1. For new bytes, reserve capacity at `POST /transfers`. The server returns the session ID, expiry and part size. Send numbered parts to `PUT /transfers/{transferId}/parts/{part}` with their SHA-256 digest. Stream through a qualified custody adapter, outside the database transaction. Identical retries succeed and conflicting digests fail.
2. After interruption, query the session and resume missing parts after rechecking identity and source digest. Ask the user to reselect the original if necessary. Cancel abandoned sessions and reclaim the reservation once.
3. Call `POST …/complete`. A 202 response means verification is pending. Check actual type, size, checksum, quarantine and scan status. Before commit verify the target revision again. Store the immutable custody receipt and audit event atomically. Poll the same session after a timeout. A failed replacement leaves the prior use intact.
4. Authorize again on every preview, download and derivative. Unavailable evidence must not hide its parent record. A new DonLoft revision never silently changes historical evidence. Revoking one use preserves other authorized uses. Withdrawing the underlying authority blocks all dependent reads.
5. Do not rely on browser link revocation to recover a downloaded copy. Restrict active formats, render previews in an isolated context and avoid private content in the static service worker cache.

## PostgreSQL design

Use a workspace identifier on every tenant-owned relation. Require same-workspace composite foreign keys within each owning module. Preserve public resource IDs while validating cross-module references through their owning services. Use decimal columns for monetary amounts, ISO currency codes, calendar dates for obligations and UTC timestamps for events. Use JSONB for versioned field definitions and dynamic values.

| Relations | Keys and invariants |
|---|---|
| workspace, local_identity, member | Unique issuer and subject for the local identity mapping. One active membership per workspace and person. Track role, status, time zone and policy revision. |
| tool, category, tag, tool_tag | Retain existing catalog IDs, category and multiple department associations. Keep legacy tags intact even if the review UI shows one department. Preserve the mapping from Free, Licensed and Subscription to the original uppercase access enums. |
| subscription, renewal, payment | Nullable tool ID. Store plan, seat count, status, cycle, anchor, next due, expected amount and currency. One accepted occurrence per agreement, schedule version and due date. Payment ID is independent. Allow at most one full reversal per source. |
| template, template_version | Unique workspace, template ID and version. Preserve the complete ordered field definition, validation rules, author, timestamp and content digest. |
| record, record_revision | Unique workspace, record ID and revision. Every revision pins its template version. Record title, state, category, department and actors are relational. Custom values and bounded rows remain a validated snapshot. |
| collection, collection_member, collection_share | One membership per collection, type and target. Separate the membership from item permissions. Persist an approved projection, expiry, revocation and keyed secret digest. Avoid raw link secrets. |
| attachment_use, transfer, transfer_part | Target type, ID and revision, custodian’s opaque asset and version reference, digest, size, type, scan and revocation state. Enforce unique part numbers and a single completed use per transfer. |
| favorite, operation, audit_event, outbox | Scope favorites by actor. Store an idempotency fingerprint and safe receipt per operation. Commit events with business changes and deduplicate delivery by stable event ID. |

Index tools by workspace, access, update time and ID. Index active subscriptions by workspace, due date and ID. Index payments by workspace, currency and date. Index records by workspace, template, status, modification time and ID. Index collection membership in both directions. Add specific JSONB expression indexes only after query measurements. Protect tenant tables with restricted runtime roles and tested row-level policies. Bind context inside the transaction to avoid leaking it into the next pooled connection.

## Retry, error and consistency rules

- Require a quoted strong ETag such as `"5"` in `If-Match` for sensitive edits. Read the current parent revision before appending a payment or publishing a template. Check expected revisions and increment atomically. Acquire locks in stable order. Never hold a transaction open across a remote call.
- Scope each `Idempotency-Key` by workspace, actor, method and path. The same key and body return the original authorized result. Different input returns 409. Check a matching committed receipt before rejecting a stale retry. Never replay a raw share secret. Rotate after ambiguous delivery.
- Deliver restricted responses with `Cache-Control: private, no-store`. Use [RFC 9457 problem details](https://www.rfc-editor.org/rfc/rfc9457) with a stable code, retry flag, request ID and optional field pointers. Do not expose a private value in an error.

| Response | Recovery |
|---|---|
| 400, 413, 415, 422 | Highlight invalid dates, fields, incompatible links, types, sizes or quota. Preserve valid inputs. |
| 401, 403, 404 | Reauthenticate on 401. Explain a denied action on a visible resource. Hide unavailable resources and private metadata. |
| 409, 412, 428 | Resolve conflicts or reload the current revision and compare before saving. Never overwrite silently. |
| 410 on transfer | Recheck the source before creating a new session. Discard expired part receipts. |
| 429, 503 or connection loss | Honor the retry interval. Retry in the foreground after reconciling the original request key or session. |

## Release and operations gates

| Gate | Required evidence |
|---|---|
| Owner review | Approve the frontend changes, live identity plan, roles, retention, public disclosure policy, operating cost ceiling, data locations, recovery targets and accountable operator. |
| Isolated validation | Run type checks, tests, schema validation, static export and responsive journeys. Exercise two tenants, a departed member, a stale tab, an invalid link, decimal and date boundaries, a duplicate payment attempt, an edited template and a missing attachment. |
| Environment | Use separate origins, credentials, issuers, clients, databases, object namespaces, worker identities and secrets. Protect session cookies and cross-site writes. Default real sharing, third-party delivery, AI and provider activation to off. Check readiness independently of process liveness. |
| Migration | Recheck the current WB schema. Add new structures without rewriting the existing migration history. Backfill a private workspace per verified owner in an isolated rehearsal. Reconcile all tools, tags and collection links. Do not infer subscriptions, payments or expanded visibility. Keep the original API usable and compare reads before any cutover. |
| Promotion | Promote an independently reviewed build by digest after a restore rehearsal. Start with synthetic data, then a restricted pilot after approval. On mismatch disable the affected writes and links. Preserve operation receipts. Return to the prior compatible build without restoring over newer data. |

**Operations.** Monitor duplicate occurrence rejections, stale updates, overdue jobs, stuck transfers, missing custody receipts, delayed outbox events, permission denials, backup age and restore failures. Escalate a confirmed access leak, missing committed attachment or failed backup immediately. Record a request ID, scoped actor identifier, operation, outcome and timing. Exclude credentials, link secrets, raw financial and field values, private filenames, signed URLs and search terms.

**Recovery.** Encrypt and isolate PostgreSQL base backups and archived write-ahead logs. Coordinate a compatible DonLoft object inventory, versions and key recovery process. Restore to an isolated target at a common recovery point. Reconcile every owner, template version, record, payment, renewal and attachment digest. Reapply later revocations and deletion restrictions before reopening. Keep share links, reminders and other outbound activity disabled during verification. Record elapsed recovery time, data loss window, discrepancies and sign-off.

**Verification scope.** The draft passed the [OpenAPI 3.1 structural schema](https://spec.openapis.org/oas/3.1/schema/2022-10-07), reference resolution, operation ID uniqueness, path parameter checks and JSON Schema validation of the included examples. Nine deliberately malformed payloads were rejected, including an invalid date, nested group, extra shared cost and simultaneous new and existing payment. These checks cover contract shape only. Tenant enforcement, decimal calculations, live delivery, file custody, recovery and migrations still need independent runtime tests.

### Technical references

- [PostgreSQL locking](https://www.postgresql.org/docs/17/explicit-locking.html), [row security and privileged roles](https://www.postgresql.org/docs/17/ddl-rowsecurity.html) and [point-in-time recovery](https://www.postgresql.org/docs/17/continuous-archiving.html).
- OWASP guidance on [file validation](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html), [authorization](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html) and [safe logging](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html).
- The [historical register](history.md) records the original application, prior proposals and later directions. See the supplied archive’s Prisma schema and tools and collections controllers for the baseline shape.
