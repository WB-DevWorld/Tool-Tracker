# Quality gate

Every pull request answers the ten questions below in its description, in the `## Quality gate` section of the pull request template. The `Quality gate` workflow checks that each question has exactly one result and a short note. It cannot check that the note is true; reviewers do that.

Keep the review proportionate. A typo fix can answer most questions with `N/A` and a reason. A change to payments, permissions, sharing, imports or anything that cannot be undone needs real evidence.

## Results

| Result | Meaning |
| --- | --- |
| `Verified` | Checked on a named build or test. Say how (test name, staging commit, device, keyboard, and so on). |
| `Failed` | Checked and did not meet the expectation. Name the `EA-` finding that records it. A `Failed` S1 finding blocks the merge. |
| `Unknown` | Not checked yet, partly checked, or checked on a different build. Say what the next check is. Unknown is honest, not a pass. |
| `N/A` | The question genuinely does not apply. Say why. An accessibility check that was skipped on a changed screen is `Unknown`, not `N/A`. |

## The ten questions

| ID | Question | What to show |
| --- | --- | --- |
| Q01 Need | Who benefits, and could something be removed instead? | The person and task, the friction observed, a simpler alternative considered. |
| Q02 Fit | Does it look, read and behave like Tool Tracker? | Consistency with the [design reference](../../apps/tracker/docs/experience.md): terms, layout, tokens, light and dark modes. |
| Q03 Journey | Can people start, finish, leave and return? | The full task including cancel, back, a denied step and returning later. Newcomers and frequent users can both find it. |
| Q04 States | Can a person tell what is true right now? | Empty, loading, saved, pending, failed, offline, conflict, expired and reversed states as relevant. Nothing unconfirmed looks done. |
| Q05 Correctness | Does the effect happen once, within authority? | Retry or double submit, a changed permission and a concurrent edit. Server-side checks and tests. |
| Q06 Inclusion | Can the supported audience complete the whole task? | Keyboard, focus, accessible names, zoom and contrast. Say what was checked manually. |
| Q07 Adaptation | What changes with device, network, role or workspace, and what stays protected? | Phone and desktop, slow or lost connection, personal and team workspaces, role switches. |
| Q08 Performance | Is it fast and proportionate in cost? | Bundle or transfer size, query count, latency, against the budgets in the [README](README.md). |
| Q09 Trust | Who can act, see, correct or reverse the result? | Workspace isolation, roles, privacy, export and deletion where relevant. |
| Q10 Evidence | What improved, who checked it and what would reopen it? | Tests and builds used, findings opened or closed in the [audit](EXPERIENCE-AUDIT.md), rollback note. |

## Format

One line per question, starting with the ID:

```
- Q01 Need: Verified — owners asked for X; removing Y was considered and rejected because Z.
- Q06 Inclusion: Unknown — automated checks pass; manual screen reader check still to do.
- Q08 Performance: N/A — documentation only.
```

Dependency update pull requests opened by Dependabot are exempt; their review is covered by the existing security and CI checks.
