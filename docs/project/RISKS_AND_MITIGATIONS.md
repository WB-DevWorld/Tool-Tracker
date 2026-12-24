# Risks and mitigations

What could go wrong that has not yet. Things that are already wrong are in [known issues](../knowledge/KNOWN_ISSUES_AND_TECHNICAL_DEBT.md). Launch blockers are in [launch status](../handoff/LAUNCH-STATUS.md). First written 2026-12-24.

Likelihood and impact are our judgement (INFERRED), not measurements.

| No. | Risk | Likelihood | Impact | What reduces it today | What would reduce it more |
| --- | --- | --- | --- | --- | --- |
| RK-01 | The production database is lost before backups leave the server | Low | Very high | Production does not start without backup storage | Test restores each month |
| RK-02 | One team sees another team's data through a missed filter | Low | Very high | One permission file, end-to-end tests of refusals | R-07, R-13 |
| RK-03 | A service that worked against a stand-in fails for real | High | Medium | All are off by default and can be switched off again | Try each on staging first (R-02) |
| RK-04 | Nobody notices that production is down | Medium | High | Containers restart by themselves | An outside uptime check and an alarm (KI-26) |
| RK-05 | Another team's work on the shared server disturbs ours, or ours theirs | Medium | High | Unique names, memory limits, agreed turns | Our own server when use justifies it |
| RK-06 | Private information is published in this public repository | Medium | High | Written rule, secret scanning, document check | A second reader; or a private repository |
| RK-07 | Browser and server disagree about a bill | Medium | High | Both have tests | One shared rule package (R-05) |
| RK-08 | Knowledge sits with one owner and with agents that forget | Medium | High | This knowledge base, the decision log, plain documents | A named second person with access to servers and accounts |
| RK-09 | A wrong change merges because no second person looked | Medium | High | Three required checks; owner's go for sensitive changes | R-09 |
| RK-10 | The app becomes slow as a workspace grows | Medium | Medium | Paging in the API | R-12 |
| RK-11 | A security advisory stops all merging on a busy day | High | Low | One fix, shared at once ([L-031](../knowledge/LESSONS_LEARNED.md#l-031-a-new-security-advisory-stops-everyone-so-fix-it-once)) | Weekly dependency updates |
| RK-12 | Personal data is kept or handled in a way the law does not allow | Medium | High | Little is collected | Notice, retention, deletion, legal advice |
| RK-13 | Two old and new versions of the product drift and both need fixing | High | Medium | Nothing new goes into the old one | Retire it (R-06) |
| RK-14 | A provider ends or changes a service (sign-in, files, AI) | Low | Medium | Each sits behind one file and a switch | Keep password sign-in until AccessLobby is proven |

`R-` numbers are [recommendations](../knowledge/RECOMMENDATIONS.md).

## Keeping this useful

Add a risk when you find one; number it next. When it happens, move it to known issues and say so here. Review the list every three months and before each launch.
