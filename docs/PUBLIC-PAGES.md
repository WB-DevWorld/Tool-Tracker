# Public pages

The pages a visitor or a search engine can read without signing in: the welcome page at `/` and the security page at `/security`. Both can be read with scripts turned off.

**The wording is approved and in the build.** The owner approved it on 29 December 2026, with a new sentence about deleting an account, which was switched on the same day. Search engines are still asked not to list any page.

This repository is public, so a new wording that waits for approval is not kept here, not even in a pull request.

## Two switches

| Switch | Off | On |
| --- | --- | --- |
| Approved wording in `apps/tracker/content/public-pages.json`, read when the tracker is built. **On** | No security page. The welcome page keeps its present words and needs scripts | Both pages carry the approved wording |
| `SEARCH_ENGINES=on` on the server, read when it starts. **Off** | Every page asks search engines not to list it, and there is no sitemap | The two pages may be listed, each with one main address, and `/sitemap.xml` names them |

The second does nothing without the first. It belongs on the live server only: staging must never appear in search results. Robots may read pages even while they are off, because a robot that may not open a page never sees that the page asks not to be listed.

## Changing the wording

1. The owner approves the new wording, in the project and not here.
2. Put it in `apps/tracker/content/public-pages.json` with a pull request that says when it was approved. The build stops if a part is missing, unknown or too long. [`wording.mjs`](../apps/tracker/scripts/wording.mjs) lists the parts, and [the sample](../apps/tracker/tests/public-pages.sample.json) shows the shape.
3. Check that every sentence is still true, above all those about sign-in, deletion and what is not done yet ([security and privacy](security/SECURITY_AND_PRIVACY.md)).

A change to the product can make a sentence untrue. Look here when one of these changes:

| Change | Sentence to look at |
| --- | --- |
| `ACCOUNT_REMOVAL` or `ACCOUNT_DELETION_DAYS` | Anything the page says about deleting an account |
| `PASSWORD_SIGN_IN` not `off` on the live site | "You sign in with AccessLobby", and that we never see the password |
| AI, attachments or a new outside service switched on | What we keep, and what is not in place yet |
| An outside security test | "No outside security company has tested Tool Tracker yet." |

## Letting people find the site

After the live site runs these pages and the owner agrees that people may find it, set `SEARCH_ENGINES=on` there and restart the tracker.

To turn the pages off again, revert the pull request or empty the setting. Search engines may take weeks to forget a page.

## Looking at wording before it is approved

Keep the file outside the repository and name it when you build:

```
PUBLIC_PAGES_FILE=/tmp/wording.json NEXT_PUBLIC_TRACKER_STORE=server pnpm build:tracker
PUBLIC_PAGES_FILE=/tmp/wording.json pnpm --dir apps/tracker test:e2e
```

The second line runs the browser tests of these pages, which are skipped in a build without them.

## Rules for the wording

- No prices and no "for whom" until the owner has decided them.
- Only what the live site does today. Features that are switched off are left out.
- The privacy notice and terms are separate texts with their own approval.
