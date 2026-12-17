# Ecosystem integration map

16 December 2026 · Technical review · No live connections

## What the product owns

**The owner selected tools, subscriptions and configurable records as Tool Tracker’s scope, with DonLoft for files.** The clarification supersedes the attachment’s cloud-drive positioning. The existing **ToolTrack** catalog (EEMR-000002) holds personal software records and collection links. **Records, Tools, Tracking App** (EEMR-000003) supplies the design direction for personal and organizational records, custom fields and repeating rows. **DonLoft** (EEMR-000117) is the designated file peer. One review interface does not merge registry identities or authorize an account migration.

Tracker owns the business record, subscription schedule, manual payment history, collection membership and purpose of each attachment. DonLoft is responsible for managed bytes and file versions in the target design. For example, a renewal decision might rely on one signed notice. Later folder moves or replacements must leave that evidence identifiable. The current local file view simulates DonLoft. Before production, qualify version-specific access, independent revocation and recovery with the peer.

The registry describes architecture targets. CAP-0006 specifies no established consumers. The 16 December DonLoft v0.3 review explicitly identifies sample sign-in, browser-local uploads and simulated delivery. The visible WB-DevWorld DonLoft repository showed size zero and no main branch in this review. No production DonLoft API, approved storage purchase, customer migration or working peer installation is assumed.

## Integration sequence

Each row describes a future connection. The evidence column distinguishes a published consumer interface from a proposed relationship. The frontend must remain usable when optional peers are unavailable.

| Order and peer | What the peer supplies | What Tracker sends or retains | Evidence and boundary |
|---|---|---|---|
| 1 · AccessLobby | Person, session, self-scoped memberships, eligible app entry | Register redirect and logout destinations. Retain local profile mapping, selected workspace, roles and item permissions. | Published human client contract. REL-00014/15. No Tracker registration established. |
| 2 · DonLoft | Durable file and version references, byte custody, authorized transfers and storage usage | Request one purpose-bound use. Keep the record, version link, business permissions and local audit. | CAP-0006, REL-00016/17. Design and local demonstration. Require a tested revocation agreement. |
| 3 · POII | Cited decisions, requirements, evidence, open questions, provenance, supersession history and bounded context packs | Offer a reviewed revision or selected exception. Keep originating records, history and sharing decisions. Save the receipt and effective version. | Documented API, accepted ownership ADR. REL-00012/13, 247/248, 287/288 describe alternate detail for two directions. Use one adapter. |
| 4 · ResearchFlow | Study protocol, questions, inclusion criteria and authorized findings | Export consented observations with schema, protocol, collection period and immutable evidence references. | Separate peer under DEC-00014/30. REL-00076/77 proposed. ResearchFlow decides inclusion and interpretation. |
| 5 · MindMesh | Optional extraction, categorization, summaries and suggestions | Send approved fields or excerpts for a declared purpose. Review suggested values alongside the source before saving. | DEC-00015, REL-00018/19. No verified execution route. Ordinary memory remains with MindMesh. |
| 6 · SearchMesh | Authorized cross-app discovery | Publish only explicitly searchable fields. Retain local filtering, fresh access checks and canonical item retrieval. | CAP-0007, REL-00020/21. Proposed. Hide restricted names, snippets, counts and stale matches. |

### AccessLobby sign-in and return

1. Register one client per environment with exact callback and logout addresses. Use the reviewed issuer and discovery metadata, Authorization Code with PKCE S256, state and nonce. Validate the signature, algorithm, issuer, timing, audience and authorized party on the server. Keep credentials and refresh tokens out of the browser.
2. Resolve `GET /v1/me`. Bind issuer, subject and durable person ID to a local profile. For an existing catalog account, require simultaneous proof of its original session and the new identity. Preserve the old sign-in path while qualifying recovery. Email matches are insufficient.
3. For approved first-party clients, verify `GET /v1/application-entry` and use `GET /v1/my-organizations` for the person's selectable memberships. Check the returned person and revalidate membership for sensitive actions. The first-party management endpoint `/v1/contexts` is reserved for AccessLobby itself. Deny suspended or unverifiable contexts. Apply Tracker grants separately to each resource, including previews, links, exports and bulk operations.
4. Return to a validated local destination only after creating the peer session. On workspace change, clear the previous workspace’s search results, selection, preview, pending reads and caches. Reauthorize queued changes upon reconnect. Give production users the contract's **This app only** and **All connected apps** sign-out choices. Verify signed backchannel logout events, bound session lifetimes and outage handling with a second client. Browser-wide logout does not end other device sessions.

A local sample profile cannot exercise these checks. The human contract does not establish credentials for background services. Machine access requires a separate reviewed arrangement.

### A file attached to two separate records

Proposed example — an organization attaches the same proof of purchase to a tool and an expense claim. Grant each use separately, scoped to workspace, file, immutable version, record and purpose. Persist opaque IDs and an integrity digest. Resolve fresh, short-lived transfers only after both item and storage checks. Keep raw bucket keys and signed transfer URLs out of durable links.

- **Replacement.** A new revision can be reviewed separately. Keep existing evidence pinned unless someone explicitly changes that use.
- **Withdrawal.** Removing the claim attachment must leave the tool attachment intact. Removing the underlying owner's authorization must block both uses. Test with a stale event arriving after withdrawal. Restoration must never silently reauthorize expired shares. Previously downloaded copies remain outside revocation control.
- **Failure.** A timeout at upload completion should yield one committed revision after reconciliation. If storage is unreachable, retain the record, identify its unavailable attachment and allow a retry. Never substitute a newer version without consent.
- **Provider choice.** The December procurement study discusses Backblaze B2, OVHcloud and Cloudflare R2. Keep placement and recovery details with the custodian. Require a tested branded transfer path, integrity and restore checks, commercial clearance, regional performance measurements and an exit rehearsal before selecting a provider. Matlao was proposed as a pilot. Its media settings grant no permission to reuse customer objects.

### POII evidence and decisions

Start in one authorized workspace with disposable data. Display a redacted preview of exactly what will leave Tracker, name the destination and request explicit confirmation. Bind provenance to origin system, workspace, object, revision and purpose. Use a least-privilege server credential for this workspace only.

| Intent | Documented POII operation | Acceptance test |
|---|---|---|
| Submit selected evidence | `POST /v1/sources` and `POST /v1/sources/:id/revisions` | An exact retry returns the existing evidence. A material correction keeps the prior revision and its citations. |
| Propose a fact, decision, requirement or question | `POST /v1/records` with evidence tied to the revision | A proposal stays a candidate until a duly authorized person reviews it in POII. A Tracker approval grants no POII authority. |
| Explain a policy or exception | `GET /v1/decisions/current`, `GET /v1/records/:id` and `GET /v1/questions/open` | Show provenance, freshness and supersession. A later policy changes the next review, preserving the historical record. |
| Recover context | `GET /v1/changes`, `GET /v1/search` and `POST /v1/exports/context-pack` | Limit by workspace, project and purpose. Respect excluded or unavailable evidence. Treat exports and indexes as derived views. |

The older registry’s one-owner description needs qualification. The reviewed POII API now documents owner, approver and viewer memberships. A scoped agent can read or propose, while confirmation requires an authorized person. This development does not establish a shared multi-tenant Tracker service. Use explicit copy or promotion for MindMesh material, preserving origin, version, conflict and deletion rules. Do not auto-export all edits, files or ordinary memories.

## Other possible consumers

These relationships come from the registry and historical comparison. Enable each only after verifying its current owner, client, schema and test environment.

| Peers | Useful exchange | Boundary |
|---|---|---|
| MeshCore, Ecosystem Compass | Publish available versions and adapter status | MeshCore owns the capability registry. A directory entry is insufficient proof of connectivity. |
| WorkflowMesh, CommsMesh, Let’s Roll | Send completion events or a permission-checked link for reminders and review | Keep task delivery separate from the outcome. Retry safely without duplicate notices. |
| DataPlane, GrowthSync360, AuditMesh | Share approved aggregates and minimal audit events | Keep local item history and enforce retention. Omit secrets and private content from telemetry. |
| Main Text, Main Image, Main Audio, Main Video | Open one allowed revision for editing or a derivative | Verify the result and attach it as a new revision or separate file. Preserve the original. |
| ADSCIS, USCR, ProcessBook, Terdusult | Fetch applicable standards and report exceptions | Preserve the exact rule version. Evidence alone does not certify compliance. |
| ERPNext, WooCommerce, B2BKing, CETECH POS, AIM PIM, Invordex, HubLoft | Associate counts, receipts, specifications or damage evidence with the relevant item | Receiving systems approve their own stock, product, order and accounting changes. |
| Suproma, Alcide, MarketSales, ServicePilot, ProjectMesh | Link supplier checks, delivery evidence, visits, inspections and milestones | Each peer retains its commercial and operational lifecycle. |
| Billing/Metering, MoneyMove, LedgerMesh, pricing services | Show usage, planned renewals, receipts and accepted posting references | Recording an expense cannot initiate a charge, change plan entitlements or settle an invoice. |
| FieldForms, FieldWorks, Open Technology Registry | Consider a common versioned capture module, sector workflows and governed tool IDs | Resolve ownership and migration before building another form engine. Purchasing a tool does not confer engineering approval. |

## Evidence checked

- **EEMR 1.2 CP18** — registry JSON, entries 000002–7, 000117, 000137, 000139, 000210. Capability rows 0006, 0007, 0020. Relationship rows 00012–87, 00247–48, 00286–88 and 00329. Overlap rows 00001–8. Companion AI guide, decisions 00014–16, 00029–30, 00035–38. Chameleon is approved as portfolio policy. Individual acceptance still requires user testing.
- **Local sources** — Compare App Ecosystems, sections on peer responsibilities, capture overlap and the POII bridge. ToolTrack handover and design discussions. REL-00286 treats legacy migration as conditional.
- **DonLoft** — Storage Procurement Decision, 2 December, architecture and adapter sections. DonLoft v0.3.0 Review Guide and DonLoft–Matlao Media Plan, 16 December. These are internal design and review records.
- **AccessLobby** — [Consumer contract at 8b94bf3](https://github.com/WB-DevWorld/AccessLobby/blob/8b94bf3a7e8d7f8c9ddf6458cbad4116ace54c1b/docs/integration-contract-v0.1.md). Check the active deployment against the exact version before use.
- **POII** — [Ownership ADR](https://github.com/WB-DevWorld/POII/blob/942eaafb92bbe8e75b0b162dde815859f5d61a2b/docs/adr/0001-ownership.md), [build baseline](https://github.com/WB-DevWorld/POII/blob/942eaafb92bbe8e75b0b162dde815859f5d61a2b/BUILD-BASELINE.md), [HTTP API](https://github.com/WB-DevWorld/POII/blob/942eaafb92bbe8e75b0b162dde815859f5d61a2b/docs/api.md) and [compatibility matrix](https://github.com/WB-DevWorld/POII/blob/942eaafb92bbe8e75b0b162dde815859f5d61a2b/docs/compatibility-matrix.md) at 942eaaf. These references establish published interfaces, with real Tracker participation still to be qualified.
