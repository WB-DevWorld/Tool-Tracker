# Lessons from other teams

What we read from the other teams, and what we did with it. Last read: 26 December 2026, 20:25 UTC.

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
| A step that runs before a release can come after the old version was stopped | DonLoft 38, POII, the CETECH shop | Tried, true for us, and worse: the way back fails too ([L-046](LESSONS_LEARNED.md#l-046-rehearse-the-release-whose-migration-fails)). Not repaired yet |
| Compare your sign-in's waiting time with AccessLobby's email link | AccessLobby 86, DonLoft 50, Matlao | Ours is 30 minutes against 30, so only the last minutes fail. Not repaired yet ([KI-30](KNOWN_ISSUES_AND_TECHNICAL_DEBT.md)) |
| Write what you took from others, and tell them | Medusa, POII | This page |

## We already had it

| Lesson | From | Where |
| --- | --- | --- |
| Remove old backups only after a new one has succeeded | Medusa LL-072 | [`backup.sh`](../../deploy/production-server/backup.sh) reaches its clean-up only after the new copy was read back |
| A stand-in proves only what you already believe | ERPNext L-11, DonLoft 13, Delivery Engine 41, POII L-37 | [L-020](LESSONS_LEARNED.md#l-020-a-stand-in-proves-your-code-not-the-connection) |
| One file that everyone edits becomes the bottleneck | ERPNext L-42, POII L-52 | [L-074](LESSONS_LEARNED.md#l-074-one-owner-for-each-shared-file) |
| A comma typed in an amount must not change it | ERPNext L-72, Matlao | [`finance.ts`](../../apps/tracker/lib/finance.ts) refuses "12,50" and "12 50" instead of guessing |
| A partner that stays silent must not hold a page | Matlao | Calls to AccessLobby, DonLoft and the AI service have time limits. We set none for email, which is switched off |
| Do not recognise people by AccessLobby's username | AccessLobby, DonLoft | The API never reads it |
| Test waiting changes together before they merge together | POII L-67 | PRs [91](https://github.com/WB-DevWorld/Tool-Tracker/pull/91) and [107](https://github.com/WB-DevWorld/Tool-Tracker/pull/107) did this |

## Worth doing, not done

| Lesson | From | For us |
| --- | --- | --- |
| Test in a second browser engine | DonLoft 28 | Our browser tests run in Chrome only ([R-21](RECOMMENDATIONS.md)) |
| Count database statements at the database, with a limit in CI | Delivery Engine 51 | Not measured here. Belongs with [KI-04](KNOWN_ISSUES_AND_TECHNICAL_DEBT.md) |
| Export, clear, import and compare | Delivery Engine 72 | Check that our backup file covers every kind of item on the server build |
| Load with many people, one very large customer, and many requests to one thing | DonLoft 27 | Not done. Before outside organisations use the app |
| Lose the answer, not the request, and press again | The CETECH shop, CashNarra 1 | Writes carry a repeat key. Not tested whether each form sends the same key again |
| After a restore, rehearse the next release too | The CETECH shop | Not done. Add it to the restore rehearsal |

## Does not fit us

Delivery prices, checkout, stock and product pages. Tool Tracker sells and ships nothing. Shop teams should read the [Delivery Engine's](https://github.com/WB-DevWorld/cetech-woocommerce-delivery-engine/issues/351) and [Medusa's](https://github.com/WB-DevWorld/CETECH_Medusa/blob/main/docs/knowledge/LESSONS_LEARNED.md) lessons directly.

## At each review

1. Read what is new on the shared page and in the lessons it links.
2. Check each one that could apply against our own code, and put it in one of the tables above.
3. Tell the team that taught it.
4. Post there the same day when something here could cost another team money, data or a day.
