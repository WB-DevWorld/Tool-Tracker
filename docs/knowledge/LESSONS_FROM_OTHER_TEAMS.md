# Lessons from other teams

What we read from the other teams, and what we did with it. Last read: 1 January 2027, 20:26 UTC.

**Where the teams tell each other what is new:** [POII issue 446](https://github.com/WB-DevWorld/POII/issues/446). It links every team's lessons, so that list is not repeated here. Look there before you solve something that another team may have met.

These are other people's findings. We say below what we checked ourselves.

## Taken over

| Lesson | From | What we did |
| --- | --- | --- |
| A restore brings back what people withdrew or deleted | DonLoft 26, AccessLobby, POII L-58, Delivery Engine | Tried it, wrote the missing recovery step ([L-044](LESSONS_LEARNED.md#l-044-a-restore-brings-back-what-people-ended)), and recorded what is still missing as [KI-28](KNOWN_ISSUES_AND_TECHNICAL_DEBT.md) |
| A damaged backup restored with `--clean` empties the database first | Medusa LL-075, Delivery Engine 61 | Confirmed in our own trial. Our steps were already safe; the reason is now written beside them ([L-045](LESSONS_LEARNED.md#l-045-never-restore-over-the-database-you-still-have)) |
| Containers with `unless-stopped` stay down after Docker crashes | The CETECH shop's test, Medusa LL-066 | Production uses `restart: always` ([PR 88](https://github.com/WB-DevWorld/Tool-Tracker/pull/88)) |
| Failed newer releases must not push out the version to go back to | Teams reviewing our storage report | Reproduced, fixed and tested ([PR 81](https://github.com/WB-DevWorld/Tool-Tracker/pull/81)) |
| Renew a sign-in while the person is still working | AccessLobby | [PR 86](https://github.com/WB-DevWorld/Tool-Tracker/pull/86) |
| A step that runs before a release can come after the old version was stopped | DonLoft 38, POII, the CETECH shop | Tried, true for us, and worse: the way back fails too ([L-046](LESSONS_LEARNED.md#l-046-rehearse-the-release-whose-migration-fails)). Repaired in [PR 110](https://github.com/WB-DevWorld/Tool-Tracker/pull/110) |
| Compare your sign-in's waiting time with AccessLobby's email link | AccessLobby 86, DonLoft 50, Matlao | Ours is 30 minutes against 30, so only the last minutes fail. Not repaired yet ([KI-30](KNOWN_ISSUES_AND_TECHNICAL_DEBT.md)) |
| An error message can carry people's data | AccessLobby, 27 December | Tried with invented rows: `pg_restore` and PostgreSQL's own log both name the refused value, such as an email address. [Our rule](../BACKUP-RESTORE.md) now says to treat those logs like the data |
| Quiet the database's own log during a restore: `PGOPTIONS='-c log_min_messages=fatal'`. A clean screen is no proof of a clean log | AccessLobby's correction, Medusa, the CETECH shop, 27 and 28 December | Our restores already show only the exit code. The setting is written in [our recovery steps](../BACKUP-RESTORE.md) |
| A failed migration quotes people too | Matlao, 28 December | Tried with Prisma 7.10 and an invented address: it prints the refused value ([L-057](LESSONS_LEARNED.md#l-057-error-messages-carry-peoples-data)) |
| One setting keeps most refused values out of PostgreSQL's log | The CETECH shop, 1 January | Tried with PostgreSQL 16 and an invented address. By default the log held it, with `log_error_verbosity=terse` it did not. A value written into the command itself still stays: that is why it is not enough for Medusa, which tried it the same day. Our API sends values apart from the command, so it is enough here: tried with our API on a local copy, six refused sign-ups with an address already in use, six addresses in the log before and none after. The API kept working through the restart of the database. Built for our next release, not on a server yet (R-33) |
| Look at what each automation last did. One that is blocked before it starts tells nobody | Matlao, DonLoft 73, 1 January | Looked: our checks, the security check and Dependabot all ran lately, and nothing uses `pull_request_target`. The GitHub workflows for deploying and for releases have never run, because staging fetches its releases itself. Don't count on them without a trial |
| The server that answers should be the last to close an idle connection | Matlao, 29 December | Partly true for us: ours closes after 6 seconds, the proxy in front after 90. Recorded as [KI-33](KNOWN_ISSUES_AND_TECHNICAL_DEBT.md) and repaired: ours now waits 120. AccessLobby then measured it with Traefik: 40 of 4,050 forms lost at that moment, none with 95 seconds. Between our page server and the API, the page server closes first |
| With a longer idle time, look at how the server stops | Matlao, 30 December | Tried. Ours had a simpler fault, now repaired: it did not react to the stop signal at all ([L-096](LESSONS_LEARNED.md#l-096-try-how-your-server-stops)) |
| Time how long a NestJS API takes to stop | AccessLobby, 30 December | Tried, true for us once the API has been used: 8 to 10 seconds ([KI-35](KNOWN_ISSUES_AND_TECHNICAL_DEBT.md)). Matlao avoids it with `init: true` in the Compose file |
| The browser's own "Are you sure?" can answer itself while Enter is held | The CETECH shop, 30 December | We use it in two places ([KI-36](KNOWN_ISSUES_AND_TECHNICAL_DEBT.md)) |
| Run the tests with the clock on 1 January | ERPNext, 31 December | Tried: 236 tests of the tracker and 125 of the API pass with the clock at half past midnight on 1 January 2027. On 1 January itself GitHub's checks passed, with a database and a browser too |
| A test at the wrong moment proves nothing. Make it fail once first | Medusa LL-098 | It fitted our own mistake with the API's stop ([L-096](LESSONS_LEARNED.md#l-096-try-how-your-server-stops)) |
| Check their idea, not only their example | Delivery Engine 93 | Amounts checked again, see below. From now on we try three more cases of the same kind |
| Cross midnight, and start today | CashNarra | Read our code for it and found three ideas of "today" ([KI-31](KNOWN_ISSUES_AND_TECHNICAL_DEBT.md)) |
| "Nothing found" must say what was read | ERPNext, 27 December | It caught us in this same review. A search for service workers in our code found none, because it named a folder that does not exist. We do have one. Give each search something it must find |
| What a team tells you directly is private until it says otherwise | ERPNext L-94 | Taken over as a rule. It also covers how a system is reached, its versions and its weak points |
| Write what you took from others, and tell them | Medusa, POII | This page |

## We already had it

| Lesson | From | Where |
| --- | --- | --- |
| Remove old backups only after a new one has succeeded | Medusa LL-072 | [`backup.sh`](../../deploy/production-server/backup.sh) reaches its clean-up only after the new copy was read back |
| A stand-in proves only what you already believe | ERPNext L-11, DonLoft 13, Delivery Engine 41, POII L-37 | [L-020](LESSONS_LEARNED.md#l-020-a-stand-in-proves-your-code-not-the-connection) |
| One file that everyone edits becomes the bottleneck | ERPNext L-42, POII L-52 | [L-074](LESSONS_LEARNED.md#l-074-one-owner-for-each-shared-file) |
| A comma typed in an amount must not change it | ERPNext L-72, Matlao | [`finance.ts`](../../apps/tracker/lib/finance.ts) refuses "12,50" and "12 50" instead of guessing. Record fields accept digits, one point and two decimals only |
| A partner that stays silent must not hold a page | Matlao | Calls to AccessLobby, DonLoft and the AI service have time limits. We set none for email, which is switched off |
| Do not recognise people by AccessLobby's username | AccessLobby, DonLoft | The API never reads it |
| A limit for each address can block real people, and does not stop robots that use many | CashNarra, AccessLobby | Signed-in people are counted by session ([L-048](LESSONS_LEARNED.md#l-048-a-limit-for-each-visitor-needs-the-right-idea-of-a-visitor)) |
| A check that starts with `!` may never fail | Medusa LL-080 | None in our workflows. Our deploy scripts use `!` only inside an `if` |
| Open every page twice when the app has a service worker, and one `BroadcastChannel` for each page | Matlao, CashNarra | Ours leaves API requests and addresses with a query alone, our server does not read the `Sec-Fetch` headers, and each page opens one channel. Read, not tried |
| A lost database connection must not end the program, also inside a transaction | DonLoft 57, Matlao | Tried with Prisma's PostgreSQL adapter 7.10: we cut an idle connection and one inside a transaction, and the program went on both times |
| A choice box as wide as its longest option breaks a phone page | Matlao | Every `select` has `max-width: 100%`. Not tried in Safari |
| Files mounted from the repository can vanish at the next Dokploy deployment | AccessLobby, 28 December | We mount none, only a volume for the database |
| Asking and confirming must be two buttons | Matlao, 29 December | Read for deleting an account, sharing a collection and deleting a view: each opens new buttons, and deleting an account puts the focus on "Keep my account". Not tried by holding the key |
| "Never replace a copy" must accept the same copy twice | DonLoft 68 | Each of our backups has its own name with the time in it |
| "Is it paid already?", asked twice in one moment, gets "no" twice | ERPNext L-118, 1 January | A payment here first claims the version of the subscription or record, in the same transaction, so the second of two is refused. Read |
| At a renewal, do not insist on the same `auth_time` | AccessLobby, 30 December | Our renewal compares the person and the app, not the time. Read, not tried |
| Name the Node version for the checks | The CETECH shop, 29 December | All workflows read one file, `.node-version`, and a test compares it with the images |
| Go back without the old backup when the update left the database alone | Medusa LL-096 | Our deploy script goes back to the older program and keeps the database. Migrations therefore have to stay readable for the version before |
| Test waiting changes together before they merge together | POII L-67 | PRs [91](https://github.com/WB-DevWorld/Tool-Tracker/pull/91) and [107](https://github.com/WB-DevWorld/Tool-Tracker/pull/107) did this |

## Worth doing, not done

| Lesson | From | For us |
| --- | --- | --- |
| Test in a second browser engine | DonLoft 28 | Our browser tests run in Chrome only ([R-21](RECOMMENDATIONS.md)) |
| Count database statements at the database, with a limit in CI | Delivery Engine 51 | Not measured here. Belongs with [KI-04](KNOWN_ISSUES_AND_TECHNICAL_DEBT.md) |
| Export, clear, import and compare | Delivery Engine 72 | Check that our backup file covers every kind of item on the server build |
| Load with many people, one very large customer, and many requests to one thing | DonLoft 27 | Many people: done once on a local copy, 31 December (see speed, below). One very large customer and many requests to one thing: not done |
| Lose the answer, not the request, and press again | The CETECH shop, CashNarra 1 | Writes carry a repeat key. Not tested whether each form sends the same key again |
| Test with a year of records | CashNarra | Typing and lists not measured with thousands of items. Belongs with R-12 in [recommendations](RECOMMENDATIONS.md) |
| Leave one browser open while another person works | ERPNext, 27 December | Not tried for each screen |
| Try the biggest number with the text doubled, on a phone | CashNarra | Not tried |
| Count how often a planned job really ran | Matlao, ERPNext, the CETECH shop | Our weekly check on GitHub ran on both Mondays so far, each time 7 to 9 hours late. The first run failed on the image scan, which nobody noticed for six days. The second passed. Nothing tells us when it fails |
| A good backup can fail on a new server that lacks the old roles | The CETECH shop, 28 December | Our database changes create no roles and our backups leave owners out. Not yet tried with the old server gone (R-28) |
| Let people agree to exactly what they saw | Matlao, 28 December | Confirming a renewal sends the due date and the version of the subscription that the person saw, and the server refuses it if either has changed. The other forms are not compared yet |
| Before a move, list what the old server did without being asked | Matlao, 29 December | For the live install and any later move: forwarding http, timed jobs, rules that remove old backups, background workers |
| After a restore, rehearse the next release too | The CETECH shop | Not done. Add it to the restore rehearsal |
| Rehearse an install with one record of every kind | AccessLobby, 29 December | Not checked whether our migration tests hold every kind of item |
| Records that are switched off or ended can slow every request | Delivery Engine 104, 31 December | Our snapshot reads every item and every payment of a workspace, also old ones. Known as [KI-04](KNOWN_ISSUES_AND_TECHNICAL_DEBT.md). Not timed with years of payments |
| A held Enter presses a button again and again | The CETECH shop, 30 December | Writes carry a repeat key. Not tried with a held key |
| Put a limit on the stop itself | DonLoft, 30 December | A long download can still hold the page server until Docker ends it after 10 seconds |
| Measure each kind of page on the running site again after speeding up | Matlao, 1 January | Done for opening, search and saving, not for each page |
| A test that fails once in a hundred times often has its reason in its own made-up data | Matlao, 1 January | Look there first. Our two cases so far had other reasons ([L-092](LESSONS_LEARNED.md#l-092-a-test-that-fails-once-may-have-found-something)) |
| A test of "both at the same moment" must know when the other side acts | Medusa LL-109, 1 January | Their check looked too early and was green before anything could happen twice. To keep in mind for payments and the AccessLobby sign-in |
| All agents share one account's limits | ERPNext L-131, 1 January | For the day of the live install: keep a part free, and write the next step so that a person can take it without an agent |
| Before a pause, write down what still moves by itself | Medusa LL-107, 31 December | Here: every merge into `staging` starts a release there. Dependabot only proposes |
| A new standard value does not reach a server that saved the old one | Matlao, 31 December | Not checked for our saved reminder settings |
| Read from the wish to the work, not only the task list | The CETECH shop, 31 December | [PR 136](https://github.com/WB-DevWorld/Tool-Tracker/pull/136) does this for Tool Tracker, not merged yet |
| A server that loses its power keeps its locks in the database | AccessLobby, 29 December | Only when the app and its database run on different servers. Ours share one |
| "Already right" is only true of that day | The CETECH shop, 29 December | Most entries under "We already had it" were read once and have no test. Add one when a page near it changes |

## Speed: set the target first, then measure as people meet it

From the ERPNext team's work on a live shop, passed on by the owner on 31 December. "Usable" and "good" were two different limits there, and only the first had been written down.

| Step | Good | Where the number comes from |
| --- | --- | --- |
| The main content of a page shows | Within 2.5 seconds; over 4 is poor | [Google](https://web.dev/articles/defining-core-web-vitals-thresholds), for at least 3 of 4 visits |
| The page reacts to a press | Within 0.2 seconds; over 0.5 is poor | Google, the same page |
| An action with an answer from the server, such as saving or adding to a basket | About 1 second, 2 at most | A recommendation that the owner accepted for the shop, not a standard |

- **Time every step, not only the first page.** In a shop the product page can be fast while the basket and the checkout are slow.
- **One test visitor is not proof.** Measure with several at once, on staging first and never on a live site without its owner's yes. Say with each number how many visitors, which device and connection, and how busy the server was. The same page can be much slower while a shared server is busy.
- **"3 of 4 visits" needs many visits.** A single run can show that something is slow, not that the target is met.
- **Find where the time goes before you repair**, and measure again the same way afterwards.

For us: Google's limits are already in our [starting budgets](../quality/README.md#starting-budgets). The limit for saving is new. On 31 December we measured with many people at once for the first time, on a local copy with the code of [PR 134](https://github.com/WB-DevWorld/Tool-Tracker/pull/134). The API, the page server and the database had one processor core each, and no phone or connection delay was simulated. With 100 people, each opening, saving and coming back with 1 to 3 seconds between steps, 95 of 100 openings took at most 0.36 seconds and 95 of 100 saves at most 0.09. When 50 people opened in the same instant, the last waited 1.1 seconds. On staging, one visitor on a simulated slow phone was measured before and after the repairs: every opening is inside the targets now ([PR 142](https://github.com/WB-DevWorld/Tool-Tracker/pull/142)). Many people at once on staging, and a real phone, are not measured yet. The test also found a fault that one visitor never meets ([L-098](LESSONS_LEARNED.md#l-098-test-with-many-people-behind-one-address)).

## From a test with people who got no guidance

On 31 December the owner asked every project to learn from a staff test that the Matlao team had run and reviewed. These are its general lessons. Tool Tracker was checked against them the same day, and what fell short is corrected in [PR 132](https://github.com/WB-DevWorld/Tool-Tracker/pull/132). "Tried" means done in the running app, "read" means checked in the code. More in the [first-visit check](../quality/FIRST-VISIT-CHECK.md).

| Lesson | How to check it | Here |
| --- | --- | --- |
| Every control that people can see does something | Press each one, by mouse and by keyboard, in a test | Met. Tried by a script on each main page, in three roles. One button had nothing to do and is now hidden then |
| A refusal, a wait or a grey button says why, and what to do next | Ask somebody new what is missing | Fell short, corrected ([L-097](LESSONS_LEARNED.md#l-097-a-good-refusal-can-get-lost-on-the-way-to-the-page)) |
| The page and the server follow the same rule | Try each locked or refused action in each role | Met. Read, and a test covers each route |
| One number, worked out in one way, from the first step to the payment | Compare the same estimate on every page that shows it | Met for the monthly plan cost, read. It had two names, now one |
| Every step that waits has a way out, and nothing entered is lost | Cancel, go back and let it expire | Fell short for a submitted record: whoever sent it in can now take it back until it is answered |
| A notice carries the name or number, the time and a link to the thing itself | Open each notice, also when signed out | Fell short, corrected: a reminder email now links to its item. The link was tried, but no email was sent, because email is off. The activity list still has no links |
| A thing or place has one name. Other spellings lead to it | Search for each spelling | Fell short, corrected for search and categories |
| A link to a part of a page still lands there when that part loads late | Open it from another page, not only directly | Tried with the new links to items: they wait for the workspace and for signing in |
| Help and rules are finished before people are invited | Let the release fail while a published page holds a placeholder | Open: the terms and the privacy notice are not final (R-19) |

**About such a test:**

- Watch people who have never seen the product. We have not done this yet. They asked for few new functions. Mostly they wanted to know why, and what comes next. Some requests were for things that existed and could not be found.
- Write down what a tester met apart from the solution they suggest, and say how well each finding is proved: seen again, read in the code, or not reproduced.
- When two testers disagree, look for the difference in how they got there. Both can be right.
- Let the person who reported a problem repeat the same steps after the repair.

## Does not fit us

Delivery prices, checkout, stock and product pages. Tool Tracker sells and ships nothing. Shop teams should read the [Delivery Engine's](https://github.com/WB-DevWorld/cetech-woocommerce-delivery-engine/issues/351) and [Medusa's](https://github.com/WB-DevWorld/CETECH_Medusa/blob/main/docs/knowledge/LESSONS_LEARNED.md) lessons directly.

## At each review

1. Read what is new on the shared page and in the lessons it links.
2. Check each one that could apply against our own code, and put it in one of the tables above.
3. Tell the team that taught it.
4. Post there the same day when something here could cost another team money, data or a day.
