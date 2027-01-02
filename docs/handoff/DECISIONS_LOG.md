# Decision log

The story by date. For the state of each decision, its number and what is still open, see the [register](DECISION_REGISTER.md).

## 2027-01-02

- **Two recommendations approved.** The owner agreed to R-33 (the database log leaves out refused values) and R-34 (update proposals cover the base image of all three apps). Proposals only: nothing is merged automatically.
- **Teams and organizations.** The owner decided that Tool Tracker's teams use AccessLobby organizations once its live sign-in works. From now on, any app that needs an account which is neither a person nor an AI uses an AccessLobby organization. First the [plan](../identity/ACCESSLOBBY-ORGANIZATIONS-PLAN.md); nothing is built or switched on by it.

## 2027-01-01

- **Automatic updates.** The owner asked for one way, in all projects, to find software updates and take the safe ones automatically and on a schedule. Each project keeps its own rules, tests and releases; large changes and database changes need a person's approval. Another team leads the design, and its [proposal](https://github.com/WB-DevWorld/Monitoring-Stack/pull/16) is not approved yet. Nothing changes in Tool Tracker until then: Dependabot proposes, and people or the launch work merge.

## 2026-12-31

- **Three sources of truth.** The owner asked for a complete reorientation and a record that never has to be rebuilt: what the business wants, what the code does, and why, kept apart and compared continuously. The latest code must not overwrite the original intention. `CLAUDE.md` is the way in. It began read-only; new architecture waits for the owner's approval. It is documentation work, so `PAUSED` does not stop it, and it does not pause the approved launch work.
- **Speed.** The owner passed on another team's targets: a page within 2.5 seconds, an action within about 1 second, tested with several visitors at once.

## 2026-12-29

- **Public pages.** The owner approved the wording of the welcome and security pages as written, including the list of what is not in place yet. The next decision made one sentence untrue, that an account can't be deleted in the app. The owner approved a new one the same day. It does not cover search engines, prices, the target audience, the terms or the privacy notice. See `docs/PUBLIC-PAGES.md`.
- **Deleting an account.** The owner chose: 30 days to change one's mind, then the account and its own workspace are removed for good, and shared teams keep the work without the name ([details](../security/SECURITY_AND_PRIVACY.md#deleting-an-account)). Removing is switched on.

## 2026-12-28

- **January 2027 launch.** The owner set January 2027 as the firm launch target for all projects and asked for everything that does not need the owner to be built, tested, merged and deployed to staging, in parallel. This is owner-directed work, so `PAUSED` does not stop it. Production keeps its own release steps.

## 2026-12-25

- **Learning together.** The owner asked every team to record what it learns continuously, technical or not, and not only at milestones; to invite the other teams, read their lessons and use them; and to tell them about important new ones instead of only filing them. This replaces the three-day rhythm of 23 December with a daily review. It is documentation work, so `PAUSED` does not stop it. Nothing of it is merged before the launch without the launch work's agreement.

## 2026-12-24

- **Live sign-in.** The owner chose that the live site is shown in AccessLobby's list of apps and that AccessLobby is its only way in. Entered here on 31 December.
- **Fill from text.** The owner agreed to an Anthropic key with a spending limit for it, and to pasted text being kept by Anthropic for up to 30 days. It goes on staging first. This is not an approval for production.
- **Project knowledge.** The owner asked for one complete, evidence-based body of knowledge in this repository, kept in step with the code as a permanent rule and not a one-off exercise. The way in is `PROJECT_KNOWLEDGE_INDEX.md`; the rules are in `DOCUMENTATION_MAINTENANCE.md`. Nothing confidential goes into this public repository, no standard is claimed without evidence, and local files are not overwritten before they are saved.
- **Merging and record.** The owner asked that each finished piece is merged as soon as it is ready, tested and safe, and that the project record is kept both on GitHub and in the local project folder. Reporting must not replace the work itself. This is not an approval to install on production.
- **Pending pull requests.** The owner asked for all pending pull requests to be merged between 02:19 and 10:19 UTC. Required checks still apply, so TypeScript 7 (PR 6) and Node 26 (PRs 39 and 40) stay open: their checks fail. This lifts the hold on dependency updates and on attachments (PR 65). It does not cover installing on production.

## 2026-12-23

- **Sharing lessons.** The owner asked for the project's full history and lessons to be kept in this repository, shared with the Complicated Storefront team, and updated with new findings every three days. This is owner-directed documentation work, so `PAUSED` does not stop it. It lives in `docs/knowledge/` and changes no product code.
- **Launch.** The owner set a 26 December 2026 launch target and asked for a launch review, merging whatever needs no owner input, a status update about every 15 minutes and a check of the other teams' repositories every 30 minutes until launch. This is owner-directed work, so `PAUSED` does not stop it. The scheduler allows one run an hour at most, so both run hourly. Status lives in `LAUNCH-STATUS.md`. Production, sign-in changes and credentials still wait for the owner.
- **Sign-in.** The owner said: "This project should use AccessLobby", in answer to the missing password reset. This moves up the 21 December plan and replaces a password reset of our own. AccessLobby sign-in is built beside the existing one and stays off until a client is registered. When to remove email and password sign-in is still open. See `docs/identity/ACCESSLOBBY-SIGN-IN-PLAN.md`.
- **Launch place.** The owner chose to launch on the production server on 26 December, once there is a web address and backup storage off the server. Nothing is deployed there before both exist.
- **Sign-in.** The owner decided that Tool Tracker should use AccessLobby. This replaces a password reset of our own, which was started and stopped unmerged.
- **AI.** The owner asked for useful AI features, starting with Fill from text. Rules for any AI feature: it uses only what it was given and leaves gaps rather than guessing; a person checks the result before it is saved; the page says it is AI and where the text goes; it is off until the owner supplies a key; usage is limited. Adding a key, spending, new tables and deployment settings stay with the owner.

## 2026-12-21

- **Quality standard.** The owner adopted a product quality standard for Tool Tracker: a design reference, a living experience audit and a ten-question quality gate on every pull request, checked by CI. See `docs/quality/`. Only the public-safe summary lives in this repository.
- **Sign-in.** Keep Tool Tracker's own accounts working now and plan the move to AccessLobby sign-in. See `docs/identity/ACCESSLOBBY-SIGN-IN-PLAN.md`. Authentication changes in that plan still need owner approval at each stage.

## 2026-12-17

The first four lines were in the project chat only and were entered on 31 December.

- **Server data.** The owner chose to connect each feature to proper server tables one at a time, with team permissions enforced on the server, over saving one whole copy.
- **Collections.** Only the owner of a collection edits or deletes. The owner can let others add, and can let anyone comment.
- **Files and email.** They are not to be hidden. The owner sets up those accounts.
- **Reminders.** In the app, plus optional email. At most 5 emails before the date and 3 after, set for each reminder, with defaults for the account.
- **Frontend.** The owner chose the Tool Tracker v0.3 review build (frontend evaluation 0.3.0, source revision `c33a853`) as the product frontend. It replaces `apps/web` progressively. It enters this repository as `apps/tracker` in its current browser-local demo mode, then moves to server data one feature at a time. `apps/web` stays until each capability it provides has a server-backed equivalent in `apps/tracker`.
- **Delivery.** Work continuously in small PRs into staging. Every merged state must build, pass tests and remain usable if development pauses. Unfinished server features stay behind a switch until complete.
- **Autonomy.** Routine work (UI, tests, documentation, fixes inside existing behavior, dependency patch and minor updates) may be merged by the operator after all required checks pass. The owner approves database migrations, authentication and permission changes, workflow and deployment configuration, major dependency upgrades, anything touching a live environment, and product-direction changes.
- **Approved records.** Staff assigned to an approved record may log follow-ups. Approved fields stay locked. A supervisor can reopen with a reason. This is the behavior v0.3 demonstrates.
- **Operator.** The earlier scheduled routine is paused (see `PAUSED`). Development continues under the owner's direction.

## 2026-12-15

- Continue from the shared stable source in WB. Keep the imported history and tags intact. Reuse the module boundary check without adopting the unfinished data model.
- Keep the modular monolith, public module entry points, existing auth and same-origin proxy. Work in small complete increments. Defer breaking API, schema, identity and sharing policy changes to a product decision.
- Validate releases with a real disposable database, images, restart and restore. Package the Git revision so work can resume without a hosted deployment. Preserve data independently.
- Routine work may be merged after evidence and review under the [policy](../DEVELOPMENT-RELEASE-POLICY.md). Deploy to isolated runners automatically. Treat remote hosting as a separate activation. Retire the historical backup waiver.
