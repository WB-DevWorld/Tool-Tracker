# Lessons from other teams

What we read from the other teams, and what we did with it. Last read: 29 December 2026, 20:30 UTC.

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
| The server that answers should be the last to close an idle connection | Matlao, 29 December | Partly true for us: ours closes after 6 seconds, the proxy in front after 90. Recorded as [KI-33](KNOWN_ISSUES_AND_TECHNICAL_DEBT.md) and repaired: ours now waits 120. Between our page server and the API, the page server closes first |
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
| Test waiting changes together before they merge together | POII L-67 | PRs [91](https://github.com/WB-DevWorld/Tool-Tracker/pull/91) and [107](https://github.com/WB-DevWorld/Tool-Tracker/pull/107) did this |

## Worth doing, not done

| Lesson | From | For us |
| --- | --- | --- |
| Test in a second browser engine | DonLoft 28 | Our browser tests run in Chrome only ([R-21](RECOMMENDATIONS.md)) |
| Count database statements at the database, with a limit in CI | Delivery Engine 51 | Not measured here. Belongs with [KI-04](KNOWN_ISSUES_AND_TECHNICAL_DEBT.md) |
| Export, clear, import and compare | Delivery Engine 72 | Check that our backup file covers every kind of item on the server build |
| Load with many people, one very large customer, and many requests to one thing | DonLoft 27 | Not done. Before outside organisations use the app |
| Lose the answer, not the request, and press again | The CETECH shop, CashNarra 1 | Writes carry a repeat key. Not tested whether each form sends the same key again |
| Test with a year of records | CashNarra | Typing and lists not measured with thousands of items. Belongs with R-12 in [recommendations](RECOMMENDATIONS.md) |
| Leave one browser open while another person works | ERPNext, 27 December | Not tried for each screen |
| Try the biggest number with the text doubled, on a phone | CashNarra | Not tried |
| Count how often a planned job really ran | Matlao, ERPNext, the CETECH shop | Our weekly check on GitHub ran on both Mondays so far, each time 7 to 9 hours late. The first run failed on the image scan, which nobody noticed for six days. The second passed. Nothing tells us when it fails |
| A good backup can fail on a new server that lacks the old roles | The CETECH shop, 28 December | Our database changes create no roles and our backups leave owners out. Not yet tried with the old server gone (R-28) |
| Let people agree to exactly what they saw | Matlao, 28 December | Confirming a renewal sends the due date and the version of the subscription that the person saw, and the server refuses it if either has changed. The other forms are not compared yet |
| Before a move, list what the old server did without being asked | Matlao, 29 December | For the live install and any later move: forwarding http, timed jobs, rules that remove old backups, background workers |
| After a restore, rehearse the next release too | The CETECH shop | Not done. Add it to the restore rehearsal |

## Does not fit us

Delivery prices, checkout, stock and product pages. Tool Tracker sells and ships nothing. Shop teams should read the [Delivery Engine's](https://github.com/WB-DevWorld/cetech-woocommerce-delivery-engine/issues/351) and [Medusa's](https://github.com/WB-DevWorld/CETECH_Medusa/blob/main/docs/knowledge/LESSONS_LEARNED.md) lessons directly.

## At each review

1. Read what is new on the shared page and in the lessons it links.
2. Check each one that could apply against our own code, and put it in one of the tables above.
3. Tell the team that taught it.
4. Post there the same day when something here could cost another team money, data or a day.
