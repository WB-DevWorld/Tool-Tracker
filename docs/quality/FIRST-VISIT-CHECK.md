# First-visit check, 24 December 2026

A walk through Tool Tracker as someone who has never seen it, from the welcome page to each main feature.

**How it was done.** The real-user build ran on a development machine with the real API and a fresh PostgreSQL database, driven through a Chromium browser at 390 × 844 and 1366 × 800. An overview, tools, expenses, calendar, team and templates pass was added at 768 × 1024. The people were a stranger, a new account, a supervisor, a staff member and a viewer.

**What it does not show.** The staging site was not opened: this workspace's network does not allow it. No first-time person was watched. No screen reader, real phone, Safari or Firefox was used. AccessLobby sign-in, attachments, email and AI were off.

## The ten questions, page by page

"Fixed" means it failed on `8286d87` and passes with this change. Finding numbers are in the [experience audit](EXPERIENCE-AUDIT.md).

| Page | Check | Result |
| --- | --- | --- |
| Welcome | One purpose; the main button is on the first phone screen | Pass |
| Welcome | Plain, true words | Fixed: promised receipts that real accounts cannot attach (EA-017) |
| Welcome from an invitation | What people came for is on the first screen | Fixed (EA-015) |
| Create account, sign in | One main button; a wrong password or a short one is explained | Pass |
| Overview | One main button | Fixed on 28 December: a new account sees one question and one main button (EA-027) |
| Overview | Checked as every kind of person | Fixed for viewers (EA-013) |
| Tools | No dead ends | Fixed: the first tool could not be saved without a category (EA-009, EA-016) |
| Subscriptions, payments | Costs and consequences are shown before saving | Pass: the payment form states the next due date and that no money moves |
| Expenses | A sensible choice is already made | Fixed (EA-010) |
| Expenses | One name for each thing | Fixed for new expenses: the button said "New expense" and the form said "New record" |
| Records | One decision at a time | Partly: the form shows status, category, departments, template, fields and schedule together |
| Records, approvals | Submit, return, resubmit and approve, as staff and supervisor | Pass |
| Calendar, templates, trash, search | Empty and filled | Pass |
| Lists | One name for each thing | Fixed: the sort button said "Latest" and its menu "Recently updated" |
| Insights | Small screen | Fixed (EA-018) |
| Import | No dead ends | Fixed (EA-009, EA-016) |
| Team | No dead ends; checked as every kind of person | Fixed (EA-011, EA-012, EA-014) |
| Settings, help | Plain, true words | Fixed (EA-017) |
| Notifications | Reachable on a phone | Fixed (EA-018) |
| Every dialog | Nothing covers the work; the keyboard returns to where it was | Fixed: focus was lost on closing |
| No connection | A clear state with a way back | Pass: "Tool Tracker is unreachable" and Try again. Nothing can be read offline |

## Repeated with AccessLobby as the only sign-in

The walk was repeated on 24 December on `c237ee7`, with `PASSWORD_SIGN_IN=off` as on the live site, at 390 × 844 and 1366 × 800. A local stand-in played AccessLobby, so this does not test AccessLobby's own pages or service. The other limits above still apply.

| Page | Check | Result |
| --- | --- | --- |
| Create account, sign in | One main button; no password field; cancelling returns with a reason | Pass |
| Refused, unverified or suspended | The reason is given in plain words | Pass |
| Invitation | It survives the trip to AccessLobby and back in the same tab | Pass |
| Invitation in another tab | No dead ends | Fixed (EA-023) |
| Sign out | True words; nobody is left signed in without knowing | Fixed (EA-019) |
| Sign-in ends while writing | No dead ends | Fixed (EA-020) |
| AccessLobby out of reach | A clear state with a way back | Fixed (EA-021) |
| Privacy | True words | Fixed (EA-022) |
| Collections, adding by others, comments | As owner, staff and viewer | Pass |
| Tools, subscriptions, payments, records, approvals, import, trash | As supervisor and staff | Pass |
| Every main page | As viewer: nothing offered that a viewer can't do | Pass |

## Checked again on 31 December against a staff test elsewhere

Another of our products was tried by staff without guidance. Its general lessons were checked here on `081202b` with a supervisor, a staff member and a viewer of one team. "Tried" means done in the running app, "read" means checked in the code.

| Lesson | How | Result |
| --- | --- | --- |
| Every visible control does something | Tried: a script pressed every button and link on each main page, and those in the windows they open, in each role | No dead button. Reset all did nothing when no filter was set (EA-036) |
| A refusal says why and what to do next | Read, then tried | Fell short (EA-032) |
| One honest total | Read | Overview, Subscriptions and Insights use the same sum. Two names for it (EA-034) |
| Every waiting step has a way out | Read, then tried | Invitations, account deletion and payments had one. A submitted record did not (EA-031) |
| Notices carry the item, the time and a direct link | Read, then tried | Fell short (EA-033). The activity list has times but no links yet |
| Each place keeps one name | Read | Fell short (EA-034) |
| Page and server follow the same rule about who may edit | Read, and the route test in `apps/api/test/permissions.e2e-spec.ts` | Same rule |
| A link to a part of a page works when that part loads late | Tried with the new item links | The link waits for the workspace, and for signing in |
| Other spellings find the same thing | Read, then tried | Fell short (EA-035) |
| Help and rules are finished before people are invited | Read | No sample or draft text in the build for real accounts. The terms and the privacy notice are not final |
| Watch people who have never seen the product | Not done | Still recommendation 7 below |

## Left as recommendations

1. **Shorten the record and expense form.** Done for expenses, subscriptions and tools on 28 December (EA-028). Other records still show every field, because the fields are the work.
2. **Start a new expense as Complete.** Done on 28 December (EA-029).
3. **Hide filters, layouts and Save view while a list is empty,** and put its Add button in the empty space.
4. **Show Team in the personal menu.** It is found only by opening the workspace switcher.
5. **After creating a team, point to inviting people.** It opens an empty overview; Invite member is under Team.
6. **Say why someone is back on the welcome page** when their sign-in ran out while they were away.
7. **Watch one or two first-time people** use the staging site before inviting a wider group.

## Keeping it checked

`apps/tracker/e2e/accesslobby.test.mjs` covers sign-up, both ways of signing out and an invitation where AccessLobby is the only sign-in.

`apps/tracker/e2e/first-item.test.mjs` covers the first question, the short forms and an expense that counts at once.

`apps/tracker/e2e/crash.test.mjs` covers a page that crashes: the message, its error number, what is sent, and the way back.

`apps/tracker/e2e/places.test.mjs` covers returned and approved work reaching the person who sent it, and lists that keep their filter, place and open item.

`apps/tracker/e2e/staff-lessons.test.mjs` covers taking back a submitted record, a link straight to an item, a used invitation link and a search in another spelling.

`apps/tracker/e2e/first-visit.test.mjs` repeats the main journey in CI: a newcomer on a phone saves a first tool and expense and finds them after a reload; a team is started, a viewer is invited, joins and stays in it. It also checks sideways scrolling, script errors and serious accessibility faults. Both journeys fail on `8286d87`.

Run it with a migrated test database, a built API and a real-user tracker build:

```bash
pnpm build:api && NEXT_PUBLIC_TRACKER_STORE=server pnpm build:tracker
DATABASE_URL=postgresql://… pnpm --dir apps/tracker test:e2e   # CHROME_PATH if Chrome is not installed
```
