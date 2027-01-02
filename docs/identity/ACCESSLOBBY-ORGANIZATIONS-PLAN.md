# Plan: teams use AccessLobby organizations

**State: designed on 2 January 2027. Nothing is built.** The owner decided on 2 January that Tool Tracker's teams will use AccessLobby organizations once the live sign-in works, and that an account which is neither a person nor an AI is an AccessLobby organization in every app ([D-34](../handoff/DECISION_REGISTER.md)). How to get there, below, is RECOMMENDED. It replaces the organizations part of stage 4 in the [sign-in plan](ACCESSLOBBY-SIGN-IN-PLAN.md#stages).

## The result

- Every team belongs to one organization at AccessLobby. AccessLobby keeps its name, its type, its owners and who belongs to it.
- Tool Tracker keeps what is its own: supervisor, staff and viewer, branches, departments, and all the work. An organization role never becomes a Tool Tracker role.
- A personal workspace stays personal. It belongs to a person, so it needs no organization.

Nothing else in Tool Tracker is such an account. Vendors are names on an item, branches are parts of a team, and the DonLoft connection is a service with its own key.

## What AccessLobby offers

Read on 2 January in its repository at `bb92267`. VERIFIED means read in its code or contract, not tried by us. "Their answer" means that team told us on 2 January; Lines that name OWN-006, STD-002 or ORG-005 were read again later that day at `4333d38`, after that work was published.

| Fact | Evidence | Label |
| --- | --- | --- |
| Ten types: business, sole proprietor, nonprofit, school or training centre, association, cooperative, community organization, government institution, project organization, informal group. The type is optional, described by the owner, and must never grant anything | [ADR 023](https://github.com/WB-DevWorld/AccessLobby/blob/main/docs/adr/023-organisation-types.md) | VERIFIED |
| Three roles: owner, administrator, member. Several owners are allowed | `organizations.ts` | VERIFIED |
| An organization's ID never changes and is never reused. Staging and production have different IDs for the same company | [Their answer](https://github.com/WB-DevWorld/AccessLobby/issues/432) | VERIFIED |
| An app can't create an organization, invite people or change members. People do that on AccessLobby's website | [Contract](https://github.com/WB-DevWorld/AccessLobby/blob/main/docs/integration-contract-v0.1.md) | VERIFIED |
| **A person shares one organization with an app, or none.** After that choice the app can't see their others | [ORG-001](https://github.com/WB-DevWorld/AccessLobby/blob/main/docs/handoff/decisions/ORG-001.md) | VERIFIED. Conflicts with people in several teams |
| An app's own service can ask whether a known person still belongs to the organization they chose | [STD-001](https://github.com/WB-DevWorld/AccessLobby/blob/main/docs/handoff/decisions/STD-001.md) | VERIFIED. Has the same limit of one |
| An operator can suspend an organization. Apps see `suspended` and must not act for it. Nothing is deleted | [ORG-003](https://github.com/WB-DevWorld/AccessLobby/blob/main/docs/handoff/decisions/ORG-003.md) | VERIFIED. Not in the production release of 28 December |
| From three people on, an organization needs an owner and two more people in charge. If not, it can't add apps; nobody loses access | [OWN-004](https://github.com/WB-DevWorld/AccessLobby/blob/main/docs/handoff/decisions/OWN-004.md) | VERIFIED. Not in that production release |
| Every organization needs a second owner within 90 days, one-person organizations included, and is otherwise frozen until it has one. For an existing one the days count from the rule's first install on that server | [OWN-006](https://github.com/WB-DevWorld/AccessLobby/blob/main/docs/handoff/decisions/OWN-006.md) | VERIFIED. On their staging by their status page. Production needs the owner's yes |
| A person can create an organization on the page where they choose it, and return through our launch link. We may suggest a type; no other value of ours comes back | [ORG-005](https://github.com/WB-DevWorld/AccessLobby/blob/main/docs/handoff/decisions/ORG-005.md) | VERIFIED. On their staging by their status page |
| Our service can ask about an organization itself, without naming a person. It gets `frozen` when only the second owner is missing, and `suspended` when an operator stopped it. Memberships say `suspended` for both. The answer is given only while somebody still shares the organization with us | [STD-002](https://github.com/WB-DevWorld/AccessLobby/blob/main/docs/handoff/decisions/STD-002.md) | VERIFIED |
| The date of a coming freeze isn't given to apps | [Their answer of 2 January](https://github.com/WB-DevWorld/AccessLobby/issues/465) | Their answer |
| Invitation emails don't leave yet. Supervisors share the links by hand: 50 new ones a day, valid for seven days, each for one email address | [Their answer of 2 January](https://github.com/WB-DevWorld/AccessLobby/issues/465) | Their records |

Our five questions and their answers are in [AccessLobby issue 465](https://github.com/WB-DevWorld/AccessLobby/issues/465).

## Linking the teams that already exist

The live site isn't installed, so it has no teams yet. Staging has test teams; how many is UNKNOWN from here. Teams made on the live site between its opening and this change are the ones that matter, so a short gap means few to link.

**Rules**

1. A person links a team. No program does it, and nothing is matched by name or email.
2. Linking changes one thing: the team gets an organization. Members, roles, items, payments and history stay as they are.
3. It can be undone by any supervisor until stage 3 is switched on for that team.
4. Nobody loses access because their team isn't linked yet.

**Before the first link:** make a backup and restore it once. Then count, without reading names: teams, teams with one member, teams with one supervisor, and supervisors who have never connected AccessLobby.

**Step by step**

1. A supervisor opens Team and chooses "Connect an organization". If they sign in with a password, they connect their AccessLobby account first (Preferences, built).
2. AccessLobby asks which organization to share. They pick one or create one there. We suggest asking inside the company first, so that it doesn't get two.
3. They come back through a fresh AccessLobby sign-in, and our server reads the choice itself. It accepts no ID from the browser. Our own session remembers which team they were linking; if it is gone, they start again.
4. The server checks that this is the same person, still a supervisor of this team, and an owner or administrator of an active organization.
5. A page shows both names side by side, the type and the start of the organization's ID, and says what will change. Nothing is saved before "Connect".
6. The link and a line in the team's activity are saved together. Every supervisor sees who connected what.

**Cases that need care**

| Case | What happens |
| --- | --- |
| The supervisor is only a member of the organization | Refused, with the advice to ask one of its owners |
| Two teams of one company | Both may link to the same organization. Nothing is merged. The page mentions the other team only to somebody who is in it |
| Two supervisors choose different organizations | The first link stands. Changing it means undoing it first, and both steps are in the activity |
| Somebody is in several teams | Each team is linked on its own. Proving membership of two at once isn't possible today. After linking one, they choose the next organization at AccessLobby for the next team |
| No supervisor has an AccessLobby account | The team goes on as it is and shows the reminder |
| The return from AccessLobby is interrupted, or done twice | Nothing is saved, or the same link once |

## Stages

One switch for each environment, `off` at first. Staging goes first each time, and production needs the owner's yes.

| Stage | What is built | Starts when | Undo |
| --- | --- | --- | --- |
| 0. Ready | Nothing | The live sign-in works, and AccessLobby's production has the second-owner rule and the question about organizations, or a date for them | |
| 1. Link | One table: team, issuer, organization ID, name, state, when last checked, who linked it. The steps above, and their undo | After stage 0 | Switch off. Links are kept and ignored |
| 2. New teams | Starting a team starts with an organization. The notices and read-only state for a frozen one (below). Joining by link stays | Linking worked on staging, and creating and choosing on one page exists | Switch back to stage 1 |
| 3. Members | Everybody in a linked team also belongs to its organization. Whoever leaves the organization loses the team, and their open work goes to the supervisors, as today | The owner agrees to this rule, and AccessLobby lets a person share several organizations with one app (Q-10) | Switch back to stage 2. People are not removed again by going back and forth |

**In stage 3 nobody is removed by the switch itself.** The member list first shows "not in the organization yet" for 30 days. Supervisors invite those people on AccessLobby. Only a clear "no longer a member" ends access. "Unknown", "not shared" and an outage never do.

A link for joining a team then also needs membership of the organization. People who work with a company for a while can be its guests at AccessLobby.

## If an organization is frozen

**The team can be read, not changed.** The same holds when an operator suspended the organization; only the message differs. It would be wrong to lock people out of renewal dates and payments they depend on, and AccessLobby's contract forbids acting for such an organization. AccessLobby's team reads its contract the same way; its owner has not decided it.

| | While frozen |
| --- | --- |
| Opening, searching, exporting, opening files | Works |
| Reminders in the app and by email | Go on, because vendors still charge |
| Adding, editing, payments, approvals, comments, invitations | Stop, with the reason. What was typed stays in the form |
| Removing a member, leaving, naming another supervisor, deleting one's own account | Works |
| Items, files and history | Nothing is deleted or moved, however long it lasts |
| Personal workspaces and the person's other teams | Not affected |
| After a second owner is added | Everything works again at the next check. Nobody has to do anything here |

**What people read before.** We can't know the date or how many owners there are, so we can't count down. AccessLobby's own pages show the date and send the reminders. We say it once when a team is linked, and keep it on the team page for supervisors:

> AccessLobby asks every organization to have two owners. Check yours there, so that this team doesn't become read-only. [Open AccessLobby]

**What people read while it is frozen:**

> This team can be read but not changed, because *Blue Door* has no second owner at AccessLobby yet. Your work is safe. An owner can add one now. [Open AccessLobby]

A frozen organization broke no rule, so we never call it suspended. For one that an operator suspended, we aren't told why and don't guess:

> This team can be read but not changed, because *Blue Door* is suspended at AccessLobby. Your work is safe. Its owners can see more there. [Open AccessLobby]

If we only know a membership's `suspended`, we can't tell the two apart. Then we say "on hold at AccessLobby".

Three things are easy to miss:

- **A second supervisor here is not a second owner there.** The notice must say "owner at AccessLobby" and link to the right page. A second owner is somebody accountable for the account, not a legal owner of the company.
- **A team of one person** can't meet the rule alone, and there is no exception. Before they start a team, the page offers the personal workspace.
- **Our own organization needs two owners too.** A service of a frozen organization can't sign in, and then we couldn't check anybody's.

## Where it touches the code

- `apps/api/src/auth/accesslobby.ts`: the access token is not kept after sign-in, so the organization is read during the return in step 3. Later checks use `POST /v1/standing` with a service of our own, which needs its own registration and key.
- `apps/api/src/workspaces`: every route already asks for the member's role. The read-only state needs a second question on every route that writes, and a test that tries each of them.
- `departures.service.ts` and the [list of personal data](../security/SECURITY_AND_PRIVACY.md): the person who linked a team.
- `snapshot.service.ts` and `Team.tsx`: the organization's name and state.

**How often we ask.** In batches about once an hour, when somebody signs in, and once more before something important, as that team advises. So a freeze can take up to an hour to show here, and so can its end. A supervisor gets a "Check again" button.

**How we read the answers**

| Answer | We do |
| --- | --- |
| Organization `frozen` | Make the team read-only, with the message about the second owner |
| Organization `suspended` | Make the team read-only, with the message about the suspension |
| Organization `active` | Lift the read-only state |
| Membership `suspended`, person `active`, and no answer about the organization | Make the team read-only, "on hold" |
| Membership `ended` | Nothing before stage 3. In stage 3, end the access |
| `not_shared`, `unknown` or a value we don't know | Nothing. The last known state stays. People may have chosen another organization |
| No answer | Nothing. The last known state stays |

We ask about the organization itself, so it doesn't matter which person linked the team. It still works only while somebody shares that organization with us. If nobody does, a frozen team would stay read-only after the freeze ended, so "Check again" then asks a supervisor to choose the organization once more.

## Checks before each switch

- Two companies, two browsers: link, undo, link again, a wrong person, a wrong organization, an interrupted return.
- Members, roles, items and payments counted before and after: no difference.
- Freeze and lift a test organization on AccessLobby's staging, and try every writing route in between.
- AccessLobby unreachable: no link is lost and nobody is removed.

## Decisions

- **The owner's, before stage 3 (Q-09):** must everybody in a team also belong to its organization? We recommend yes, so that one removal is enough when somebody leaves a company.
- **The owner's, before stage 3 (Q-10):** may a person share several organizations with one app? It changes a privacy rule of AccessLobby. Without it, stage 3 can't be built for people in several teams.
- **Ours, easy to change later:** reading goes on while frozen; several teams may share one organization; the type is never filled in for people.
