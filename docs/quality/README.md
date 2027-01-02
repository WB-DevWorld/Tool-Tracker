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
| First-load compressed transfer for an ordinary route | 400 KB or less; scripts, styles and page together 290 KB or less, checked with the offline test |
| An answer after an action that needs the server, such as saving or searching | about 1 s, 2 s at most (a recommendation, not a standard) |
| Local feedback after an action | under 100 ms where realistic; never confused with the final result |
| Critical blockers (permission bypass, data loss, critical accessibility failure) | zero |

### Measured on 31 December 2026

On a local copy. The phone is simulated: a processor four times slower, 1.6 Mbps and 150 ms for each trip. Times are the middle one of three visits, in seconds, and vary by about 0.2 between runs.

| Step | Target | Before | After |
| --- | --- | --- | --- |
| Welcome page, first visit | 2.5 | 2.3 to 2.4 | 2.0 to 2.1 |
| Signed in, nothing kept on the phone, 50 tools and 50 subscriptions | 2.5 | 2.6 to 2.7 | 2.1 to 2.2 |
| The same with 500 and 500 | 2.5 | 2.8 | 2.3 to 2.5 |
| Opening again | 2.5 | 0.7 to 0.8 | 0.5 to 0.7 |
| Opening the list of 500 tools | 1 | 1.8 | 0.4 to 0.6 |
| Slowest reaction while typing a search in 500 tools | 0.2 | 1.1 | 0.2 |
| Saving a new tool in a list of 500 | 1 | 1.7 | 0.8 to 1.0 |

On the staging site, with the same simulated phone, one visitor, 60 tools and 60 subscriptions, before (31 December) and after (1 January 2027). The two openings are the middle one of five visits, opening again the middle one of three. Nobody has tried a real phone yet.

| Step | Target | Before | After |
| --- | --- | --- | --- |
| Welcome page, first visit | 2.5 | 2.3 | 2.1 |
| Signed in, nothing kept on the phone | 2.5 | 2.6 | 2.2 |
| Opening again | 2.5 | 1.1 | 0.8 |
| Saving a new tool | 1 | 0.6 (one try) | 0.5 to 0.6 in nine tries; 1.1 in one earlier try, cause not known |
| Slowest reaction while typing a search | 0.2 | 0.1 | 0.1 |

Many people at once: 100 people, each opening, saving and coming back every two seconds or so, with one processor core each for the API, the page server and the database, and no simulated connection. 95 of 100 openings took 0.36 seconds or less and 95 of 100 saves 0.09 seconds or less. When 50 people opened the app in the same instant, the last one waited 1.1 seconds. The production kit gives the page server half a core; it used about a seventh of one.
