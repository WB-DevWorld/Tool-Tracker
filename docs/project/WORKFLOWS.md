# Workflows

How work moves through Tool Tracker from start to end: what starts it, who does it, which rules hold, and who has it next. Checked against the code at `e36f955` on 2026-12-31. How far each one is proven is in the [matrix](TRACEABILITY.md).

Who may do what is in the [role table](../architecture/API.md#roles). In a personal workspace one person is supervisor of everything. The organisation that owns a workspace is responsible for its work; Tool Tracker's team is responsible for the system.

## The whole picture

```mermaid
flowchart LR
  J[Join] --> A[Add an item]
  A --> R[Be reminded]
  R --> P[Pay or do the work]
  P --> H[History]
  A --> S[Submit a record]
  S --> V{Supervisor}
  V -->|return| S
  V -->|approve| H
  H --> R
  L[Leave] --> O[Open work handed over]
  O --> R
```

## W-01 Join

| Stage | Starts when | Who | What happens and which rules hold | Next |
| --- | --- | --- | --- | --- |
| Sign up | Someone opens the app | Newcomer | AccessLobby confirms who they are, or our own accounts do where those are on. A personal workspace appears by itself | Newcomer |
| Start a team | They need others | Newcomer | They name it and become its supervisor | Supervisor |
| Invite | Someone should join | Supervisor | A link with role, branch and department. Shown once, used once, valid for 7 days | Invited person, by any message; the app sends none |
| Accept | The link is opened | Invited person | They sign in and join with what the link gives | Member |

**Exceptions:** a used, ended or cancelled link says why. If AccessLobby is down, nobody new can sign in, and those inside go on for 90 seconds. **Done when** the member sees the team's items their role and branch allow.

## W-02 A tool or subscription, from adding to renewal

| Stage | Starts when | Who | What happens and which rules hold | Next |
| --- | --- | --- | --- | --- |
| Add | Something is owned or paid for | Supervisor or staff | Name, cost, currency and next date. Optionally a last day to cancel and a trial's end. Staff can place it only in their own branch or none | Assigned person |
| Be reminded | A date comes near | Everybody responsible | In the app always. By email if chosen, once a day at most for each reminder. The last day to cancel comes before the bill | Assigned person |
| Decide | The reminder is read | Assigned person | Keep, pause or cancel. The app only notes it; the person deals with the vendor | Same person |
| Pay | Money went out, elsewhere | Assigned person | Part, whole or waived. When the period is settled, the next date moves by itself | History |
| Correct | A line was wrong | Same rights | The latest line is reversed with a reason. Nothing is edited | History |

**Exceptions:** two people saving at once: the second is told and keeps what they typed. The same payment sent twice counts once. Another currency than the subscription's is refused. **Done when** the period is settled and the next date stands, or the plan is cancelled and its history kept.

## W-03 A record, from draft to approval

```mermaid
stateDiagram-v2
  [*] --> Draft
  Draft --> Complete: required fields pass
  Complete --> Submitted: submit
  Submitted --> Complete: take back
  Submitted --> Returned: return, with a note
  Submitted --> Approved: approve
  Returned --> Submitted: correct and submit
  Approved --> Returned: reopen, with a reason
```

| Stage | Starts when | Who | What happens and which rules hold | Next |
| --- | --- | --- | --- | --- |
| Design a form | A new kind of work | Supervisor | Published as a version. Older records keep theirs | Staff |
| Fill in | Work is done or planned | Staff | A draft may be unfinished. Every save is kept as a revision | Same person |
| Submit | It is complete | Staff, for their own or unassigned records; supervisors, for any | It locks. An unassigned one becomes theirs | Supervisors |
| Take back | They saw a mistake | Whoever submitted | Until it is answered | Same person |
| Decide | It is in the review list | Supervisor | Approve, or return with a note. The decision names the exact revision | Staff, told on their overview |
| Follow up | An approved record is due again | Assigned person | Progress and finished rounds only. The approved fields stay locked | Same person |

**Exceptions:** if it changed meanwhile, the decision is refused and the page asks to reload. **Not decided:** whether a supervisor may approve their own (Q-05). **Done when** it is approved and nothing more is due.

## W-04 An expense

An expense is a record with an amount, so W-03 applies. Its payments follow the rules of W-02, and it can repeat. Many at once come in from a CSV file: the person matches the columns, sees what will be made, and confirms. **Done when** the bill is settled; a repeating one then waits for its next date.

## W-05 Evidence

Built, and off until DonLoft is connected. Someone who may change an item adds a file to it or to one payment. Our server checks the right, sends the file to DonLoft and keeps its identity. DonLoft may hold it for a virus check. Opening asks for the right again. **Exceptions:** storage full, blocked or away are each said in words, and the item stays usable. **Done when** the file opens from the item.

## W-06 A collection

A supervisor makes a collection and owns it. Listing it shows it to the team. Two switches let others add tools or comment; only the owner removes. A link shows name, tool names and categories to anyone who has it, until the owner withdraws it. If the owner is no longer a supervisor, any supervisor stands in. **Done when** the readers it was meant for can open it.

## W-07 Someone leaves

| Stage | Who | What happens and which rules hold | Next |
| --- | --- | --- | --- |
| Leave or be removed | The member, or a supervisor | Access ends at once. Open work goes to a named person or back to the supervisors | New assignee |
| Delete the account | The person | 30 days to change their mind. Then their account and own workspace go; teams keep the work under "Former user" | Nobody |

**Exceptions:** the only supervisor of a team with others must hand it over first. **Done when** no open work points to somebody who can't act.

## W-08 When something fails

The person sees a nine-digit number. The log holds the kind and place of the fault, never what they typed. The operator [looks it up](../operations/OPERATIONS.md#find-an-error-by-its-number), and it becomes a known issue. **Gap:** nobody is told by itself about a fault that is not an outage (KI-26).

## Tool Tracker in the shops' work

It has none. Products, stock, prices, orders and customers' requests belong to other systems ([who owns which fact](../architecture/INTEGRATIONS.md#who-owns-which-fact)).

## Keeping this page

Change a workflow here only when the owner decides it should work differently. When only the code changed, that is a difference for the [matrix](TRACEABILITY.md).
