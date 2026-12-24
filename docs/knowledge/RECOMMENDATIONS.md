# Recommendations

What we suggest next, in order of value. These are proposals. Work enters the plan only through the [queue](../handoff/QUEUE.md), and items marked **owner** need the owner's decision first.

## Before or at launch

| No. | Do | Because | Effort | Who decides |
| --- | --- | --- | --- | --- |
| R-01 | Done on 24 December: bring `/api/v2` collections back to the owner's rule of 17 December: only the owner removes items, with separate switches for "others can add" and comments. Name the tests after the rules | [KI-01](KNOWN_ISSUES_AND_TECHNICAL_DEBT.md) | Small | Settled by the 17 December rule |
| R-02 | Try email, then AccessLobby, against the real services on staging before switching them on in production | [KI-02](KNOWN_ISSUES_AND_TECHNICAL_DEBT.md), [L-020](LESSONS_LEARNED.md#l-020-a-stand-in-proves-your-code-not-the-connection) | Small once accounts exist | **owner** provides accounts |
| R-03 | Walk the live staging site by hand as a stranger, a new account and a second team member, on a phone and a computer | [L-021](LESSONS_LEARNED.md#l-021-walk-through-as-every-kind-of-person) | An hour or two | Team |

## In the first weeks after launch

| No. | Do | Because | Effort | Who decides |
| --- | --- | --- | --- | --- |
| R-04 | Add one automated browser journey to CI (sign up, subscription, part payment, record with repeating rows, reload) and an accessibility check on the same pages | [KI-09](KNOWN_ISSUES_AND_TECHNICAL_DEBT.md); would have caught PR 50's fault | Medium | Team |
| R-05 | Run one shared table of examples against the browser and server rules, then move the rules to a shared package | [KI-08](KNOWN_ISSUES_AND_TECHNICAL_DEBT.md) | Small, then medium | Team |
| R-06 | Decide what happens to data in the first app, then retire `apps/web`, `/api/v1` and the old release path together | [KI-17 to KI-19](KNOWN_ISSUES_AND_TECHNICAL_DEBT.md) | Medium | **owner** |
| R-07 | Test every `/api/v2` route with a second workspace, from one list, so that a new route without a test fails | [KI-07](KNOWN_ISSUES_AND_TECHNICAL_DEBT.md) | Medium | Team |
| R-08 | Make CI finish quickly for document-only changes, use a merge queue, delete merged branches | [KI-13 to KI-15](KNOWN_ISSUES_AND_TECHNICAL_DEBT.md) | Small | **owner** for branch rules |
| R-09 | Make the quality gate a required check, and ask for a second reader on access, money and stored-data changes | [KI-10](KNOWN_ISSUES_AND_TECHNICAL_DEBT.md) | Small | **owner** |
| R-10 | Let the staging deployer retry a failed commit a limited number of times | [KI-12](KNOWN_ISSUES_AND_TECHNICAL_DEBT.md) | Small | Team |
| R-11 | Add a public-safety check like the one in Complicated Storefront | [KI-11](KNOWN_ISSUES_AND_TECHNICAL_DEBT.md) | Small | Team |

## When use grows

| No. | Do | Start when |
| --- | --- | --- |
| R-12 | Load items as needed instead of all at the start | A workspace nears 1,000 items, or opening takes over two seconds |
| R-13 | Consider database row rules as a second line of defence | Before outside organisations hold sensitive data here |
| R-14 | Move counters and limits to the database | Before running a second copy of the API |
| R-15 | Split the largest files | One by one, when a feature next changes them |

The thresholds in R-12 are our starting guess, not a measurement.

## What we advise against

- **More features before a real trial.** The next most valuable information comes from a person using it.
- **Splitting the API into services.** Nothing here needs it, and payments rely on single transactions.
- **Rewriting large files as a project of its own.** High risk, nothing the user can see.
- **Merging TypeScript 7 or Node 26 updates to clear the list.** They fail CI today; take them one at a time.
