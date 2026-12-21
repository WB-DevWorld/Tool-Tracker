# Plan: sign in with AccessLobby

Decided 2026-12-21 by the owner: **keep Tool Tracker's own accounts working now, and plan the move to AccessLobby sign-in.** Both paths run side by side until AccessLobby sign-in has passed its checks on staging. Nobody loses access during the move.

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

## Needs from the owner

- The AccessLobby environment to use for staging and its issuer address.
- Registration of the Tool Tracker staging client (callback `https://<staging host>/api/auth/accesslobby/callback`, sign-out return to the staging home page).
- Approval before stages 2, 5 and 6, which change authentication.
