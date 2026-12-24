# Product quality standard

Adopted 2026-12-21 by the owner. Applies to every pull request into `staging` from this date.

Tool Tracker helps a person or team **trust each obligation and assign its next action**: what is owned, what is due, who pays, who acts next and what evidence supports it. Every change must preserve or improve that experience. A feature is not complete just because it works technically. Sometimes the best change is to remove something.

This folder holds four working practices.

| Practice | File | Purpose |
| --- | --- | --- |
| Design reference | [apps/tracker/docs/experience.md](../../apps/tracker/docs/experience.md) and the tokens in [apps/tracker/app/globals.css](../../apps/tracker/app/globals.css) | The single description of how Tool Tracker looks, speaks and behaves. Extend it rather than inventing local patterns. |
| Experience audit | [EXPERIENCE-AUDIT.md](EXPERIENCE-AUDIT.md) | The living record of experience problems, each with a stable `EA-` ID, severity, evidence and status. |
| First-visit check | [FIRST-VISIT-CHECK.md](FIRST-VISIT-CHECK.md) | What a newcomer meets on each page, by role and screen size, and the browser test that repeats it. |
| Quality gate | [QUALITY-GATE.md](QUALITY-GATE.md) | Ten questions answered in every pull request. CI checks that each has a result. |

## Ground rules

- Permissions, workspace isolation and business rules are enforced on the server. The interface may hide what a person cannot do, but it never replaces the server check.
- Never show an unconfirmed outcome as done. Saved, pending, failed, offline, reversed and unavailable states use distinct words, not only colour.
- An action that is retried must take effect once. This matters most for payments, renewals, invitations and imports.
- Records live in Tool Tracker. File storage belongs to DonLoft. Evidence links to an exact file version.
- Target WCAG 2.2 AA. Automated checks are not enough on their own; keyboard and assistive technology checks are recorded separately.
- Keep the evidence honest: say which build, environment and method produced a result, and mark anything untested as unknown.

## Starting budgets

These are starting points to calibrate against real staging measurements, not promises.

| Measure | Starting budget |
| --- | --- |
| Largest Contentful Paint (p75) | 2.5 s or less |
| Interaction to Next Paint (p75) | 200 ms or less |
| Cumulative Layout Shift (p75) | 0.1 or less |
| First-load compressed transfer for an ordinary route | 400 KB or less |
| Local feedback after an action | under 100 ms where realistic; never confused with the final result |
| Critical blockers (permission bypass, data loss, critical accessibility failure) | zero |
