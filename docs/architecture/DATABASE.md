# Database design

PostgreSQL 17 through Prisma 7. The [schema](../../apps/api/prisma/schema.prisma) is the source of truth for columns; its comments explain most of them. This page gives the map and the rules. CI fails when a table is missing here ([documentation maintenance](../../DOCUMENTATION_MAINTENANCE.md)).

## The tables that serve the tracker

```mermaid
erDiagram
  Workspace ||--o{ WorkspaceMember : has
  Workspace ||--o{ WorkspaceInvitation : has
  Workspace ||--o{ WorkspaceTool : owns
  Workspace ||--o{ WorkspaceSubscription : owns
  WorkspaceTool |o--o{ WorkspaceSubscription : "may be paid by"
  WorkspaceSubscription ||--o{ SubscriptionPayment : ledger
  WorkspaceSubscription ||--o{ SubscriptionRenewal : periods
  Workspace ||--o{ WorkspaceTemplate : owns
  WorkspaceTemplate ||--|{ WorkspaceTemplateVersion : versions
  WorkspaceTemplate ||--o{ WorkspaceRecord : "is filled in as"
  WorkspaceRecord ||--o{ WorkspaceRecordRevision : history
  WorkspaceRecord ||--o{ WorkspaceRecordReview : approvals
  WorkspaceRecord ||--o{ WorkspaceRecordHandover : handovers
  WorkspaceRecord ||--o{ WorkspaceRecordPayment : ledger
  Workspace ||--o{ WorkspaceCollection : owns
  WorkspaceCollection ||--o{ WorkspaceCollectionItem : groups
  WorkspaceCollection ||--o{ WorkspaceCollectionComment : comments
  Workspace ||--o{ WorkspaceAttachment : files
```

### Workspaces and people

| Model | Table | Holds |
| --- | --- | --- |
| Workspace | `workspaces` | A personal space (one per person) or an organization, its currency, time zone and branch names |
| WorkspaceMember | `workspace_members` | Who belongs, with role, branch and department |
| WorkspaceInvitation | `workspace_invitations` | A one-time join link. Only a hash of its token is stored |
| WorkspaceActivity | `workspace_activity` | Added-only list of what changed and who did it |
| WorkspaceFavorite | `workspace_favorites` | Each person's own stars |
| WorkspaceOperation | `workspace_operations` | Receipts that stop a bulk action running twice |

### Tools and subscriptions

| Model | Table | Holds |
| --- | --- | --- |
| WorkspaceTool | `workspace_tools` | A tool: category, departments, website, access type, status, assignee, branch |
| WorkspaceSubscription | `workspace_subscriptions` | An agreement: cost, how certain the cost is, cycle, next renewal, last day to cancel, end of trial, automatic renewal, seats |
| SubscriptionPayment | `subscription_payments` | Ledger lines: payment, waiver or reversal. `sequence` is a line's place, used once in each subscription |
| SubscriptionRenewal | `subscription_renewals` | One row per confirmed billing period |

### Templates and records

| Model | Table | Holds |
| --- | --- | --- |
| WorkspaceTemplate | `workspace_templates` | A form's identity |
| WorkspaceTemplateVersion | `workspace_template_versions` | One published version of its fields, never changed |
| WorkspaceRecord | `workspace_records` | One filled-in form. An expense is a record with money fields |
| WorkspaceRecordRevision | `workspace_record_revisions` | A full copy at each save |
| WorkspaceRecordReview | `workspace_record_reviews` | Submit, return, approve and reopen decisions |
| WorkspaceRecordHandover | `workspace_record_handovers` | Who passed open work to whom, and why |
| WorkspaceRecordPayment | `workspace_record_payments` | An expense's ledger lines |

### Collections, reminders and files

| Model | Table | Holds |
| --- | --- | --- |
| WorkspaceCollection | `workspace_collections` | A named group, its owner's switches and its share link |
| WorkspaceCollectionItem | `workspace_collection_items` | What is in it and who added it |
| WorkspaceCollectionComment | `workspace_collection_comments` | Comments |
| ReminderEmailDefaults | `reminder_email_defaults` | A person's email reminder days, for all workspaces |
| ReminderEmailSetting | `reminder_email_settings` | Their choice for one reminder |
| ReminderEmailDelivery | `reminder_email_deliveries` | What was sent, so nothing is sent twice |
| WorkspaceAttachment | `workspace_attachments` | Where a file is in DonLoft and what it belongs to |

## Accounts (`auth` module)

| Model | Table | Holds |
| --- | --- | --- |
| User | `user` | Name, email, picture |
| Session | `session` | Signed-in sessions, with address and browser. Removed a day after they end |
| Account | `account` | Sign-in methods. Passwords are stored hashed by Better Auth |
| Verification | `verification` | Short-lived codes used by Better Auth. Removed a day after they end |
| AccessLobbyIdentity | `accesslobby_identities` | Links one account to one AccessLobby person |
| AccessLobbySession | `accesslobby_sessions` | Encrypted receipt and renewal token for a session |

## Leaving (`accounts` module)

| Model | Table | Holds |
| --- | --- | --- |
| AccountDeletion | `account_deletions` | Who asked for their account to be deleted, and from when it may go. Deleted if they change their mind; kept as proof, with an ID that names nobody, once the account is gone |

## The app itself

| Model | Table | Holds |
| --- | --- | --- |
| ErrorLog | `error_logs` | Failures of the app, and crashes of the page in a browser, under the number the person was shown. No person, workspace, address or message. Kept for 90 days |

## The first app's tables

Used only by `/api/v1` and `apps/web`. Nothing copies them to the tables above ([KI-18](../knowledge/KNOWN_ISSUES_AND_TECHNICAL_DEBT.md)).

| Model | Table |
| --- | --- |
| Category | `categories` |
| Tool | `tools` |
| Tag | `tags` |
| ToolTag | `tool_tags` |
| Collection | `collections` |
| CollectionComment | `collection_comments` |
| ToolCollectionLink | `tool_collection_links` |

## Design rules

- **Every item belongs to a workspace,** and every query filters by it. There are no database row rules behind that filter (KI-07).
- **People are plain IDs outside `auth`.** There is no foreign key, so a deleted account leaves its ID behind, and a new table that holds people must be added to [what goes and what stays](../security/SECURITY_AND_PRIVACY.md#deleting-an-account).
- **Money is `Decimal(20, 6)` with a three-letter currency.** Amounts are never added across currencies. Never use a JavaScript number for money in the API.
- **`revision`** goes up by one at each save and is the `ETag`. **`idempotencyKey`** with **`requestHash`** makes a repeated create return the first result.
- **`archivedAt`** means Trash. Deleting for good is a separate action.
- **`anchorDay`** remembers the 31st when a short month moves the due date to the 28th.
- **`cancelBy`** moves with the renewal date and keeps the same number of days' notice, when a period is paid, confirmed or reversed.
- **`dueOn`** on a record is worked out by the reminder job from the form and the follow-up, and is true for the revision in `dueRevision`. Any edit raises the revision, so the job works it out again. No other code has to keep it in step.
- **Form values are JSON,** checked by [`definitions.ts`](../../apps/api/src/workspaces/definitions.ts) against the exact form version. Field IDs are stable; labels can change.
- **The database checks the basics too:** currency format, positive amounts, valid ranges, a personal workspace having an owner.
- **Deleting a workspace deletes its contents,** except that a workspace with files is refused (`WorkspaceAttachment` restricts), because the files in DonLoft must be released first.

## Migrations

31 migrations, all in [`apps/api/prisma/migrations`](../../apps/api/prisma/migrations). They run before the API starts, followed by a seed that adds the 8 categories and 18 department tags of the first app and can run repeatedly.

| Period | Migrations | Added |
| --- | --- | --- |
| 13 to 23 November | 5 | The first app: tools, accounts, collections, tags |
| 17 to 18 December | 8 | Workspaces, subscriptions, payments, activity, invitations |
| 21 to 22 December | 11 | Templates, records, approvals, expense payments, branches, collections, reminders |
| 23 to 24 December | 3 | AccessLobby, attachments, collection settings |
| 28 December | 4 | One place per line in a subscription's ledger; last day to cancel, end of trial, automatic renewal, a record's next due date; error log; requests to delete an account |

To add one: change `schema.prisma`, run `pnpm --dir apps/api exec prisma migrate dev --name what_it_adds` against a local database, read the SQL, assign the new table an owner in `architecture-check.mjs`, and add it to this page. Then:

- Only add. Remove a column in a later release, after no running version reads it.
- Never edit a migration that has been merged. Never run `migrate dev` or `migrate reset` on staging or production.
- Releases roll back; migrations do not. The older version must still run on the newer database.
- Write the way back in the pull request.
