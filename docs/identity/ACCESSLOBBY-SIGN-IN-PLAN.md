# Plan: sign in with AccessLobby

Decided 2026-12-21 by the owner: **keep Tool Tracker's own accounts working now, and plan the move to AccessLobby sign-in.** Both paths run side by side until AccessLobby sign-in has passed its checks on staging. Nobody loses access during the move.

**Update, 2026-12-23:** the owner said that Tool Tracker should use AccessLobby. Stages 2 and 3 below are built and off until a client is registered. They have been tested against a stand-in, not against AccessLobby itself. The registration values are at the end of this page.

The technical contract is in [apps/tracker/docs/ecosystem.md](../../apps/tracker/docs/ecosystem.md#accesslobby-sign-in-and-return). This page is the delivery plan.

## Principles

- AccessLobby proves who the person is. Tool Tracker still decides what they can do: workspace membership, roles and item permissions stay on Tool Tracker's server.
- Linking an existing Tool Tracker account to an AccessLobby identity needs proof of both at the same time. A matching email address alone is not enough.
- The current email and password sign-in (Better Auth) stays available until linking and recovery are proven, then is retired through its own reviewed change.
- Credentials and refresh tokens never reach the browser.

## Stages

| Stage | What happens | Done when |
| --- | --- | --- |
| 0. Now | Tool Tracker's own accounts are the only sign-in. Features keep moving to the server. | Running on staging. |
| 1. Register | One AccessLobby client per environment (staging, then production) with exact callback and sign-out addresses. | The owner has registered the staging client and shared its issuer and client ID through the deployment secrets. |
| 2. Sign in behind a switch | Add "Continue with AccessLobby" behind a feature switch, off by default. Authorization Code with PKCE, state and nonce; token checks on the server; a local profile bound to issuer and subject. | Staging tests pass for new sign-in, return to the original page, expired session, refused consent and AccessLobby being unavailable. |
| 3. Link existing accounts | A signed-in person can link their AccessLobby identity from Profile. Both sessions must be present. Unlinking is possible while the old sign-in exists. | Linking, unlinking and recovery tested on staging with two browsers. |
| 4. Organisations and sign-out | Offer AccessLobby organisations when creating or joining a team workspace; revalidate membership for sensitive actions. Offer "This app only" and "All connected apps" sign-out. | Sign-out from another app ends the Tool Tracker session on staging. A suspended membership is refused. |
| 5. Make it the default | AccessLobby becomes the main sign-in in production. Email and password stays as a fallback for a stated period. | Owner approval after the staging results. |
| 6. Retire old sign-in | Remove email and password sign-in for linked accounts. | Owner approval. Every active account is linked or has a recovery path. |

## How it works

- **Switches.** `ACCESSLOBBY_CLIENT_ID` turns it on. `ACCESSLOBBY_CLIENT_SECRET` is optional. `PASSWORD_SIGN_IN=off` leaves AccessLobby as the only way in; the API refuses to start with that and no client. The issuer, API and website addresses are in each compose file.
- **Sign-in.** Authorization Code with PKCE, state and nonce, finished on the server. Entry is asked before an account is created. A verified email is required.
- **Accounts.** An account is bound to the issuer, subject and AccessLobby person ID. A new sign-in whose email already has a Tool Tracker account is refused, with a note to sign in by password and connect in Preferences. Connecting needs the current session and a fresh AccessLobby sign-in.
- **Session.** At most 12 hours. AccessLobby is asked again when 30 seconds have passed since the last check and the person does something. If it says no, the session ends. If it can't be reached, the session holds for 90 seconds after the last good check, then answers "try again" (503) until AccessLobby is back.
- **Two kinds of receipt.** AccessLobby's staging offers receipts that last up to 12 hours. The release on its production on 23 December offers only the 15-minute kind, so the API renews those itself with a single-use token, encrypted in the database. Our staging asks for the 15-minute kind too (`ACCESSLOBBY_SHORT_RECEIPTS`), so that a test there also covers production. A person who is away for longer than AccessLobby's own idle limit signs in again, and the API logs the refused renewal without naming anyone. While someone works on an open page, the page checks the sign-in at most every 5 minutes, so long work on one page doesn't count as being away.
- **Sign-out.** "Sign out" leaves Tool Tracker only. "Sign out of all connected apps" ends the AccessLobby sign-in in that browser too.

Not built: signed back-channel logout (the 30-second check covers it) and AccessLobby organisations in team workspaces (stage 4). Organisations have [a plan of their own](ACCESSLOBBY-ORGANIZATIONS-PLAN.md) since 2 January 2027.

## Registering the app

A signed-in person requests the app on AccessLobby's developer tools page, once per environment. `HOST` is Tool Tracker's address there: `tooltrack-staging.cetechbpa.com` on staging and `tooltrack.cetechbpa.com` in production. AccessLobby checks a TXT record on that exact host. The two web addresses can't be changed once the app is active.

| Field | Staging | Production |
| --- | --- | --- |
| Request page | `https://staging.accesslobby.com/apps` | `https://app.accesslobby.com/apps` |
| Name | Tool Tracker (staging) | Tool Tracker |
| Short description | required, 10 to 280 characters | the same |
| Client ID | `tool-tracker-staging` | `tool-tracker` |
| Callback URL | `https://HOST/api/auth/accesslobby/callback` | the same, with the production host |
| Sign-out return URL | `https://HOST/` | the same, with the production host |
| Back-channel logout URL | leave empty | leave empty |
| Visibility | hidden | the owner's choice; hidden until launch |
| Who may enter | everyone signed in (`authenticated_open`) | the owner's choice; `authenticated_open` for an open launch |

Send the request from an account that is not the reviewer's: AccessLobby refuses a review by the requester. Staging has been at its registered address since 24 December 2026. AccessLobby checked these staging values and answered our questions in [AccessLobby issue 344](https://github.com/WB-DevWorld/AccessLobby/issues/344).

Then:

1. Publish the TXT record the request shows, at `_accesslobby-verify.HOST`, and choose **Verify DNS record**. AccessLobby creates the record's value when the request is saved.
2. An AccessLobby reviewer records Tool Tracker as first party, and an AccessLobby operator activates it.
3. Put the client ID in that server's `.env` as `ACCESSLOBBY_CLIENT_ID` and run `docker compose up -d`.

**Check on staging before production:** create an account, sign in again, connect an existing account, try an unverified email, sign out both ways, end the sign-in from AccessLobby and see Tool Tracker sign out, and stay signed in for longer than 15 minutes.

**Undo:** empty `ACCESSLOBBY_CLIENT_ID` and restart the API. AccessLobby sessions end and password sign-in is as before. Accounts created through AccessLobby have no password, so they can't sign in until it is back on. The two new tables can stay.

## Still the owner's choice

- When to turn off email and password sign-in (stages 5 and 6). A new production server has no accounts yet, so it can start with AccessLobby only.
