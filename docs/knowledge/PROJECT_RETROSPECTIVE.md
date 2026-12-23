# Project retrospective

How well the work went, by area. For the events, see [history](PROJECT_HISTORY.md); for the reusable rule behind each point, see [lessons](LESSONS_LEARNED.md). Judgements here are **conclusions**; the events they rest on are facts.

## Overall

**Went well.** The frontend went from a browser-only demonstration to a server-backed product in six calendar days, in small changes that each kept `staging` working. Data safety was designed in rather than added.

**Went badly.** The product was invisible to the owner until 21 December. Faults that any first-time visitor would meet survived green tests. The things that now hold up the launch are outside the code and were asked for late.

## Area by area

Each table row gives what could have been better, why the original was weaker, the better way, what it brings, and when to do it.

### Architecture and planning

*Strong:* the `Store` seam and per-feature switches let the frontend stay while everything under it changed.

| Could be better | Why the original was weaker | Better way | Benefit | When |
| --- | --- | --- | --- | --- |
| Contract drafted before the final frontend | Missing expenses, several departments, uncertain amounts | Draft from the live screens, one slice ahead | Fewer table changes | Next new feature |
| Two frontends and two APIs kept alive | Every dependency update and CI run covers both | Plan data copy, then retire `apps/web` and `/api/v1` | Less to maintain and secure | After launch ([R-06](RECOMMENDATIONS.md)) |
| Outside needs found one at a time | Lead times discovered in launch week | One list at the start | Launch date within our control | Now, for DonLoft and AI |

### Code organisation

*Strong:* clear module boundary for `/api/v2`, checked in CI; pure rules kept apart from database code.

| Could be better | Why the original was weaker | Better way | Benefit | When |
| --- | --- | --- | --- | --- |
| Business rules written in both apps | Can drift silently | One shared package | One change, one test | Soon after launch ([R-05](RECOMMENDATIONS.md)) |
| Very large files (`Tracker.tsx` 2,096 lines) | Hard to review; conflicts between parallel threads | Split by journey when next changed | Safer parallel work | Gradually, not as a project |

### Development workflow

*Strong:* one reversible change per pull request, evidence and rollback in each.

| Could be better | Why the original was weaker | Better way | Benefit | When |
| --- | --- | --- | --- | --- |
| Auto-merge trusted without checking | PRs 45 and 46 sat for 36 hours | Merge queue, or confirm each merge | Fixes really arrive | Now |
| Every change runs every check | 16 minutes for a typing fix | Fast path for documents | Shorter queues | After launch ([R-08](RECOMMENDATIONS.md)) |
| `main` left six days behind | Other teams read old state | Promote daily | Accurate picture | Now |

### Technology choices

*Strong:* exact decimals for money, PostgreSQL transactions, first-party Nest packages for email and AI, pinned images.

| Could be better | Why the original was weaker | Better way | Benefit | When |
| --- | --- | --- | --- | --- |
| Own small web server for the static frontend | Compression and visitor addresses had to be rediscovered | Keep it, with a checklist of what a server must do; or use a proven one | Fewer launch surprises | Only if it needs more features |
| Major dependency updates waiting (PRs 1 to 10, 39, 40) | Backlog hides the urgent ones | Group minor updates; test majors (TypeScript 7, Node 26) one at a time | Quicker security fixes | After launch |

### Component and interface design

*Strong:* the prototype's screens, forms and wording were kept and are consistent.

| Could be better | Why the original was weaker | Better way | Benefit | When |
| --- | --- | --- | --- | --- |
| Demonstration content mixed into components | Sample profile and wording reached real accounts | Demonstration data enters only through the store | Cannot leak | Now, for any screen touched |
| Accessibility checked only by reading code | EA-008 still open | Automated check in CI and one manual pass | Usable by more people | Before wide use |
| Phone layout not checked by hand | Real use is often on a phone | Walk main journeys on a phone | Fewer first-day faults | Before launch |

### Database design

*Strong:* additive migrations, append-only payments, version-pinned templates, revision snapshots.

| Could be better | Why the original was weaker | Better way | Benefit | When |
| --- | --- | --- | --- | --- |
| Workspace separation only in code | One forgotten filter could show another team's data | Two-workspace tests on every route; consider database row rules | Second line of defence | Tests now, row rules later |
| No route for old catalogue data into the new tables | Existing accounts would find an empty app | Decide: copy, offer import, or none | Clean retirement of the old app | Before retiring `apps/web` |

### API design

*Strong:* safe repeats, conflict detection, one error format, hidden equals missing.

| Could be better | Why the original was weaker | Better way | Benefit | When |
| --- | --- | --- | --- | --- |
| Contract file and code kept in step by hand | Nothing proves they match | Generate or test one against the other | Other teams can rely on it | Before others integrate |
| New collections differ from the owner's rules | Behaviour copied from the prototype | Port rules as tests | Owner's intent survives | Needs the owner's answer ([R-01](RECOMMENDATIONS.md)) |

### Security and performance

*Strong:* permissions on the server, hashed invitation tokens, last-supervisor protection, image and dependency scans, honest limits on AI.

| Could be better | Why the original was weaker | Better way | Benefit | When |
| --- | --- | --- | --- | --- |
| Known proxy limitation not carried forward | One visitor could lock out all | Limitations become launch conditions | No repeat | Done for this case (PR 60) |
| All items loaded at start | Slower as a workspace grows | Page and load on demand | Predictable speed | When a workspace nears 1,000 items |
| Speed measured by download size only | Says nothing about slow queries | Time main requests with realistic data | Real limits known | After launch |

### Testing and debugging

*Strong:* real PostgreSQL in end-to-end tests, failure cases, reproduction before repair.

| Could be better | Why the original was weaker | Better way | Benefit | When |
| --- | --- | --- | --- | --- |
| Browser journeys by hand | Row-saving fault passed both test suites | Keep one automated journey | Repeats on every change | Next ([R-04](RECOMMENDATIONS.md)) |
| Three services proven only against stand-ins | Our assumptions tested against themselves | Real trial on staging | Honest "ready" | As soon as accounts exist |

### Documentation and communication

*Strong:* decisions, rollback notes and limits written at the time.

| Could be better | Why the original was weaker | Better way | Benefit | When |
| --- | --- | --- | --- | --- |
| README and status described the old app | A newcomer would build on the wrong one | Search documents for changed behaviour in each PR | Trustworthy docs | Fixed with this review; keep doing it |
| Changelog empty since v0.1.4 | No plain record of releases | One line per user-visible change | Release notes write themselves | Now |
| A server fault wrongly blamed on the server | Cost the owner time | Try the ordinary cause first | Fewer needless requests | Always |

### Prioritisation and time

*Strong:* features were built in the order that made each next one possible.

| Could be better | Why the original was weaker | Better way | Benefit | When |
| --- | --- | --- | --- | --- |
| Almost four days without a merge (17 to 21 December) | Waiting for a server, then a stopped build nobody restarted | Keep building while waiting; run builds on the server | Most of the lost calendar time was here | Done: server deploys itself |
| Work stopped overnight after "next" was announced | Nothing scheduled the next step | Start it or schedule it | No silent pauses | Always |

### Collaboration

*Strong:* one owner per shared file; other teams' code read but never changed.

| Could be better | Why the original was weaker | Better way | Benefit | When |
| --- | --- | --- | --- | --- |
| An automation nobody could identify | Could not be asked or safely stopped | Register each one: owner, purpose, how to stop | Accountability | Now |
| Agents merge their own work | The required review count is zero | Keep for routine work; second reader for access, money and stored data | Catches what the author cannot see | The owner decides ([R-09](RECOMMENDATIONS.md)) |

## How sure we are

Dates, sizes and pull requests were checked against Git and GitHub. Causes were checked where a test or message shows them. We could not measure how real people find the product, because no real use has been observed.
