# Changelog

## [Unreleased]

Everything since v0.1.4, on `staging` and not yet released under a version number. Details and ways back are in [implementation status](docs/handoff/IMPLEMENTATION_STATUS.md); the story is in [project history](docs/knowledge/PROJECT_HISTORY.md).

### Added

- People can have their account deleted. They have 30 days to change their mind, and shared teams keep their work.
- The tracker (`apps/tracker`) as the product frontend, with real accounts.
- Personal and team workspaces with roles, branches, invitations and handover of open work.
- Tools, subscriptions, part payments, waivers, reversals and renewals.
- A Files heading on every item. Until file storage is connected, it says so.
- Templates, records with earlier versions, approvals, expenses and expense import.
- A last day to cancel, the end of a trial and automatic renewal on subscriptions. Reminders count from the last day to cancel.
- Calendar, reminders in the app, insights, favourites, Trash, backup and restore.
- Collections with separate switches for adding and comments, and read-only links.
- A production kit, not yet used.
- One knowledge base for the project, with an automatic check.
- A daily storage report for shared servers that removes nothing. Installed on staging on 29 December.
- A health address that also asks the database, for monitoring from outside.
- A notice for the person whose work a supervisor returned or approved.
- A way to take back a submitted record until a supervisor answers it.
- Reminder emails that open the item itself.
- Search that forgives spaces, hyphens, accents and word order.
- A title for each view in the browser tab, and a request to search engines not to list the site yet.
- An error log: a failure shows a number, and the number finds it on the server. It holds nothing about people.
- A page that crashes says so, with an error number and a way back, instead of the framework's own message.
- A limit on requests for each visitor, and a processor cap for each container in the production kit.
- Pages run only the scripts of our own build, and browsers keep to HTTPS.
- A test that tries every route as each kind of person who must be refused.
- A switcher for people in several teams, who can also start or join another one. Until now only the first team could be opened.
- A welcome page that explains the product and a security page, both readable without scripts, in the wording the owner approved.
- One request that reads a whole workspace, and answers "nothing changed" when that is so.

### Built and switched off

- Reminder emails, Fill from text (AI), AccessLobby sign-in, and file attachments through DonLoft.
- Listing the welcome and security pages in search engines, with a sitemap.

### Changed

- Staging deploys itself after each merge that passes CI, and returns to the previous version when unhealthy.
- Every pull request answers ten quality questions.
- One press of Back passes an item that was closed, also on a slow device right after a refresh.
- Leaving or reloading a page just before its answer arrives no longer restarts the page server. One failing request can't stop it.
- The production kit makes a backup every hour, keeps one of each day for 35 days, restores the newest copy every night, and says so when backups are late.
- The production kit's backup log is readable for root only and never repeats a row that a restore refused.
- Someone with nothing yet sees one question instead of an empty overview. The subscription, expense and tool forms ask for the main things and fold the rest away.
- A new expense starts as Complete instead of Draft.
- The first page is a fifth smaller to download, its data is asked for while it downloads, and long lists are drawn a part at a time.
- People who share one address, such as an office, are no longer refused when many of them open the app.
- Opening a workspace takes a handful of requests instead of one for each subscription, and returning to the page sends nothing again unless something changed.
- People with real accounts no longer download the demonstration's sample pictures and film.

### Fixed

- Saving a new item no longer asks now and then whether to discard it.
- Every line in a subscription's ledger has its own place, and payments in another currency are refused.
- Text that the database cannot store is refused with a clear answer instead of failing.
- Pickers and links offer only items, categories and departments that the person can see.
- The reminder job reads only what is due instead of every record and subscription.
- An invitation to a second team can be accepted. Before, the page showed the first team and nothing else.
- Editing a subscription or record keeps its link to an item in a branch the person can't see.
- Going back at once on a slow device no longer clears a list's filter.
- An update whose database migration fails leaves the older version running.
- Lists keep their filter, order and place after saving, Back and a refresh, and Back closes an open item.
- Members who share a name keep their own work, and a former member's records in Trash are handed over too.
- Confirming a renewal follows the same rules as other changes to a subscription.
- Only its owner can edit, delete or remove items from a collection.
- Failed sign-ins by one visitor no longer block everyone.
- Fill from text keeps the keyboard in the form while it reads, and says that it is reading.
- Findings EA-009 to EA-018 of the [first-visit check](docs/quality/FIRST-VISIT-CHECK.md).

## [0.1.4]

- Allow a one-release, explicitly approved no-backup upgrade of an existing production environment only for v0.1.4; require exact risk acknowledgement and prior successful deployment, preserve release/source protections, and record the absence of verified backup evidence.
- Add collaborative public/private Collections: owners control visibility, and signed-in users can view, edit, contribute tools to, remove links from, and delete public collections. Private collections remain owner-only.
- Preserve individual Tool ownership and restricted public tool summaries for cross-user collection contributions; prevent disclosure of private Tool notes and department tags.
- Add 18 CETECH department tags, multi-tag editing, tag badges, and combined department filtering in My Tools.
- Seed the department catalog alongside the existing categories. Keep tool tags out of collection tool summaries.
- Automatically run the existing idempotent eight-category Prisma seed after successful database migrations in the shared staging/production Dokploy Compose migration service.
- Block API/Web startup when migration or seeding fails; preserve existing databases, volumes, authentication secrets and deployment approval gates.
- Test automatic initialization and repeat seeding against disposable PostgreSQL, and verify failure of either initialization stage prevents application startup.

## [0.1.3]

- Accept the exact Dokploy Docker volume-list label format (`Labels` as a comma-separated string) in the first-production safety preflight, while keeping support for object-shaped Docker labels.
- Continue rejecting existing ToolTrack Compose volumes, malformed project label entries, unreadable inventory, and previous successful or uncertain deployments.
- Add regression tests for unrelated labelled volumes, existing ToolTrack volumes and ambiguous label formatting. No application/database schema changes.

## [0.1.2]

- Permit **only** previous Dokploy deployments with a known `error` status during the first-production bootstrap check; never delete or rewrite deployment history.
- Still reject any successful, cancelled, active or unrecognized deployment record, and reject pre-existing PostgreSQL volumes and project containers before environment changes.
- Make failed Docker inventory queries and unexpected inventory formats return sanitized failure categories without exposing credentials or server responses.
- Keep the production approval, signed release, one-time initial deployment mode and ordinary-upgrade backup requirements unchanged.

## [0.1.1]

- Add a manually authorized initial-production deployment mode that skips the existing-database backup requirement **only** after checking Dokploy deployment history and the target Docker host for pre-existing Compose containers and persistent database volumes.
- Fail closed when Docker inventory cannot be read or the expected clean state cannot be verified.
- Keep ordinary production upgrades subject to a genuine off-server backup verified within 24 hours; do not alter or automatically remove any volume.
- Preserve peer approval, immutable image provenance, source verification and HTTPS acceptance for initial deployments.

## [0.1.0]

### Included in the initial release candidate

- Pin root Node/pnpm toolchain and document reproducible installation.
- Replace build-time API rewrites with a runtime origin proxy, preserving NestJS authentication authority.
- Add standalone Web and API Dockerfiles and isolated Dokploy Compose configuration.
- Add CI, fresh migration/auth verification, container lifecycle and restore checks.
- Add GHCR candidate publishing, source-equivalent release promotion and approval-gated production workflow.
- Preserve signed release manifests and provenance bundles as durable release assets for recovery after CI artifact expiration.
- Patch deployment-helper transitive vulnerabilities and move runtime images to digest-pinned Node 24.22.3 Alpine after scan failures.
- Add dependency/container/secret checks, deployment safeguards and operational documentation.
- Preserve existing login development, authentication and migration history.
- Use the official Dokploy GitHub App for source access with push Auto Deploy disabled; verify the actual checkout and generated Compose before Actions-controlled deployment.
- Add immutable verifier command generation, source-race/tamper tests, secret-preserving image/proof updates and manual GitHub-backed setup instructions.
- Add authenticated ToolTrack registration, login/session handling, protected Tools page, and per-user Tool create, list, view, edit and delete APIs.
- Add categories, tool access-type filtering, search, and a shadcn/ui tool-entry dialog.
- Add personal Collections with create, list, view, edit and delete operations, plus association and removal of existing tools in a collection.
- Complete the first GitHub-controlled staging deployment with immutable GHCR image digests, verified checkout and generated Compose, and public HTTPS acceptance (CI run 43748556621, attempt 3).
- Document operational fixes discovered during staging: exact Dokploy Compose path, working upstream DNS/Let's Encrypt, and category seeding.

### Known limitations and follow-up operations

- The Dashboard remains future work; this release candidate covers authenticated tool and collection management.
- Initial category records currently require the idempotent Prisma seed; automated production initialization remains follow-up work.
- Server DNS corrections were applied at runtime during staging validation and need persistent configuration before relying on certificate renewal.
- Better Auth proxy client-IP forwarding still requires trusted-proxy configuration.
- The live production environment, independently verifiable off-server database backup/restore, and first release/production deployment have not yet been approved or completed.
