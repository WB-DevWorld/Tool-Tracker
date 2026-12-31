# Integrations

Every outside service, what it is used for, and its true state. "Built, off" means the code is merged and tested against a stand-in we wrote, and has never spoken to the real service ([L-020](../knowledge/LESSONS_LEARNED.md#l-020-a-stand-in-proves-your-code-not-the-connection)).

State on 2026-12-25:

| Service | Used for | State | Turned on by | Code |
| --- | --- | --- | --- | --- |
| Better Auth (library) | Accounts, passwords, sessions | In use | Always | [`auth.ts`](../../apps/api/src/auth/auth.ts) |
| AccessLobby | Shared sign-in | On staging since 24 December. The live site is not installed | `ACCESSLOBBY_CLIENT_ID` | [`accesslobby.ts`](../../apps/api/src/auth/accesslobby.ts) |
| DonLoft | Storing attached files | Built, off | Four `DONLOFT_*` settings | [`donloft.ts`](../../apps/api/src/donloft.ts) |
| SMTP email | Reminder emails | Built, off | `SMTP_HOST` and `MAIL_FROM` | [`mail.ts`](../../apps/api/src/mail.ts) |
| Claude API | Fill from text | Built, off | `ANTHROPIC_API_KEY` | [`ai.ts`](../../apps/api/src/ai.ts), [`drafts.service.ts`](../../apps/api/src/workspaces/drafts.service.ts) |
| GitHub | Code, CI, checks read by the staging deployer | In use | Always | [Operations](../operations/OPERATIONS.md) |

Tool Tracker works fully without the ones that are off. Reminder emails and file storage stay visible with a line saying that they are not set up yet, as the owner asked on 17 December. The screens hide the others.

## What each one receives

| Service | Leaves Tool Tracker | Comes back | When it fails |
| --- | --- | --- | --- |
| AccessLobby | A sign-in request and, about every 30 seconds of use, a session check | Person ID, name, verified email | Sessions hold for 90 seconds after the last good check, then answer "try again" |
| DonLoft | The file and its name. It knows the app, never the person | File and version ID | The item still opens; the file is shown as unavailable |
| SMTP | Recipient address, item name, due date | Accepted or refused | Tried again on the next hourly run |
| Claude API | Only the text a person pastes and submits. Anthropic may keep it for up to 30 days | Suggested values with the words they came from | A clear message; nothing is saved |

**Fill from text** accepts 12,000 characters at most, and allows 20 uses per person and 200 in all per day. Those counters are in memory and restart with the app, so the real ceiling is the spending limit set at the provider ([L-061](../knowledge/LESSONS_LEARNED.md#l-061-your-own-counter-is-not-a-spending-limit)). On staging the key is added with [`set-ai-key.sh`](../../deploy/staging-server/README.md#fill-from-text). The production compose file does not pass `ANTHROPIC_API_KEY` yet; that waits for its own approval.

## Setting them up

- AccessLobby: [registration values and checks](../identity/ACCESSLOBBY-SIGN-IN-PLAN.md#registering-the-app)
- DonLoft: [step by step](../ATTACHMENTS.md#set-it-up-on-staging)
- Settings: [reference](../engineering/DEVELOPMENT.md#settings)

## Possible later connections

The tracker's [ecosystem map](../../apps/tracker/docs/ecosystem.md) (16 December) lists sister products that might exchange data one day. Treat it as a HISTORICAL design study. Apart from AccessLobby and DonLoft, none has been agreed or built.

## Adding a new one

1. Read the service's onboarding rules before choosing host names ([L-052](../knowledge/LESSONS_LEARNED.md#l-052-check-registration-rules-before-choosing-an-address)).
2. Keep it off until its settings exist, and hide it in the screens.
3. Decide what a person sees when it is slow, refuses or is down.
4. Write a stand-in for failure tests, and list the real trial as separate work.
5. Never log its keys, tokens or what people sent through it.
6. Add it to this page, the settings reference and all three deployment files.
