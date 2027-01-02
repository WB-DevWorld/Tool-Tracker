# Security and privacy

How Tool Tracker protects accounts and data, and what it holds about people. To report a problem see [SECURITY](../../SECURITY.md).

This is a public page. Open gaps are described only by effect; the owner has the details. Do not add working details here, in a pull request or in an issue.

## How it is protected

| Area | What is in place | Evidence |
| --- | --- | --- |
| Sign-in | Email and password by Better Auth, passwords stored hashed, limited attempts per visitor | [`auth.ts`](../../apps/api/src/auth/auth.ts), `serve.test.mjs` |
| Shared sign-in | AccessLobby with PKCE, state and nonce; accounts never joined by email alone. Off | [Plan](../identity/ACCESSLOBBY-SIGN-IN-PLAN.md) |
| Permission | Decided on the server, per workspace, role, branch and assignee. Every route is tried by each kind of person who must be refused | [`access.ts`](../../apps/api/src/workspaces/access.ts), [`permissions.e2e-spec.ts`](../../apps/api/test/permissions.e2e-spec.ts) |
| Hidden items | Answer 404, so nobody learns that they exist | [API](../architecture/API.md) |
| Foreign sites | Changes accepted only from our own address, checked twice | [`serve.mjs`](../../apps/tracker/scripts/serve.mjs), Better Auth |
| Input | Every body and query validated, unknown fields and text that cannot be stored refused, size limited | [`pipes.ts`](../../apps/api/src/workspaces/pipes.ts), [`plain-text.ts`](../../apps/api/src/plain-text.ts) |
| Too many requests | Counted for each visitor and refused past a limit ([details](#limits-for-each-visitor)). In production each container also has a cap on memory and processor | [`serve.mjs`](../../apps/tracker/scripts/serve.mjs), `serve.test.mjs`, the production compose file |
| Database | Reached only on a private network. Queries go through Prisma | Compose files |
| Invitation links | One use; only a hash is stored | `members.service.ts` |
| Files | Always sent as downloads, never opened as a page. Scanned for viruses only where DonLoft's scanner is on | [Attachments](../ATTACHMENTS.md) |
| Pages | Run only the scripts of our own build, load only our own files, cannot be framed; no content-type guessing; camera, microphone and location refused. On an HTTPS address, browsers keep to HTTPS for 30 days | [`serve.mjs`](../../apps/tracker/scripts/serve.mjs) |
| Search engines | Every page asks not to be listed until the owner turns that on for the two [public pages](../PUBLIC-PAGES.md) | [`serve.mjs`](../../apps/tracker/scripts/serve.mjs), `publicPages.test.mjs` |
| AI | Off. Sends only pasted text, stores and logs none of it, a person confirms | [`drafts.ts`](../../apps/api/src/workspaces/drafts.ts) |
| Secrets | In `.env` on the server, mode 600. Scanned for on every pull request | [Operations](../operations/OPERATIONS.md) |
| Error log | Keeps the kind and place of a failure, never its message, the address asked for, the person or the workspace. Browsers may report crashes of the page: only fixed forms fit, and at most ten a minute are kept | [`errors.ts`](../../apps/api/src/errors/errors.ts), [`crash.ts`](../../apps/tracker/lib/crash.ts), `errors.e2e-spec.ts`, `crash.test.mjs` |
| Supply chain | Frozen lockfile, pinned Actions and images, vulnerability checks required to merge | [Development guide](../engineering/DEVELOPMENT.md#dependencies) |
| History | Payments are added or reversed, approvals are kept, activity is only added | [Database](../architecture/DATABASE.md) |

## Limits for each visitor

The tracker's server counts `/api/v2` requests, and the two questions of `/api/auth` that every page asks (`get-session` and `accesslobby/options`), for a minute at a time:

| Who | Counted by | A minute |
| --- | --- | --- |
| Signed in | Their session, so colleagues who share one address never use up each other's | 6,000 |
| Not signed in, or a session the API has not accepted yet | Internet address, or the household's network for IPv6 | 600 |
| `/api/v2/health` | The same, with a count of its own | 600 |

- **Why so high:** saving a large import or a restored backup sends one request for each item. Opening a workspace no longer needs many.
- **Not counted here:** pages and their files, and the rest of `/api/auth`, such as signing in, which has the API's own limits for each address.
- **When it is reached:** the answer is 429 with `Retry-After`. The page says so and keeps what was typed.
- The counts live in memory. A restart starts them again. Addresses are used only for counting and are not written down. `TRUST_PROXY` must match the proxies in front.

## What it holds about people

| Data | Why | Who can see it |
| --- | --- | --- |
| Name, email, optional picture | Account | The person; members of their team |
| Password, hashed | Sign-in | Nobody |
| Sessions with address and browser | Sign-in safety | The person's account; server administrators |
| Items, amounts, notes, forms | The product | According to workspace, role and branch |
| Who did what and when | Accountability | Members, for items they can see |
| Reminder choices and emails sent | Reminders | The person |
| AccessLobby identity and encrypted tokens | Shared sign-in, when on | Nobody |

People also choose what to write in free text and in their own forms. A team may enter sensitive information that we never asked for.

Outside services receive only what is listed in [Integrations](../architecture/INTEGRATIONS.md#what-each-one-receives). There is no analytics, advertising or tracking.

A copy of the app's own files is kept in the browser for speed. Real-user builds do not keep answers from the server offline.

## Deleting an account

A person asks under Preferences. For a waiting period (30 days unless set otherwise) everything keeps working, every page shows the request, and one button withdraws it. Then the account is removed for good. The owner confirmed this rule on 29 December. `ACCOUNT_REMOVAL=off` on a server stops removing; requests are then only kept, and the page says so.

| Goes | Stays |
| --- | --- |
| Name, email, password, sessions, the link to AccessLobby | The AccessLobby account, which is not ours |
| The personal workspace, and a team nobody else is in | A shared team's items, records, payments and history, under an ID that names nobody |
| Starred items, reminder choices, and the name beside comments and on used invitations | The text of comments in a shared team, shown as "Former user" |
| Everything the person had in the first app, with their comments there | Whatever people typed about someone in names, notes and forms |

- **A team is never left without a supervisor.** The only supervisor of a team with other members must make someone else one first. If that happens while they wait, the account is held and the page says why.
- **Open work** goes back to the team unassigned, as when a member leaves.
- **Files** go to DonLoft's Trash first; the workspace they were in follows. How long that Trash keeps them is DonLoft's rule.
- **Backups** made earlier still hold the account until they are deleted themselves. After a restore the request is back too, so the account is removed again, if the backup was made after the person asked.

## What is not done yet

| Gap | Effect | Status |
| --- | --- | --- |
| No password reset, and email addresses are not confirmed | A person who forgets a password needs help | AccessLobby will settle it |
| No export of everything about one person | A person can export a workspace backup | Open |
| No written retention period | Trash and history are kept without end. Rows nobody can use or see any more are [removed daily](../operations/OPERATIONS.md#what-is-removed-by-itself) | Owner's decision |
| Only a short privacy and storage note, not a full privacy notice | Needed before the public is invited | Owner's decision |
| Separation between workspaces rests on application code | One missed filter could show another team's data | KI-07 |
| No independent security test | Unknown faults | RECOMMENDED before outside organisations hold sensitive data |

Which standards apply, and how far we are, is in the [standards assessment](../standards/STANDARDS_ASSESSMENT.md).

## Rules for anyone working here

1. Never commit credentials, server addresses, personal names, business figures or details of an open gap. The repository, its pull requests and its logs are public. CI checks documents for some of these; it cannot catch them all.
2. Hiding something on a page is not protection.
3. Test every "no" in the permission table, with a second workspace.
4. A change to access, money or stored data asks the owner first ([release policy](../DEVELOPMENT-RELEASE-POLICY.md)).
5. Use invented data on staging and in tests.
6. Never log what people typed.
