# Public pages

The pages a visitor or a search engine can read without signing in: the welcome page at `/` and the security page at `/security`. Both can be read with scripts turned off.

**They are off.** The owner approves their wording first. This repository is public, so wording that waits for approval is not kept here, not even in a pull request.

## Two switches

| Switch | Off, as now | On |
| --- | --- | --- |
| Approved wording in `apps/tracker/content/public-pages.json`, read when the tracker is built | No security page. The welcome page keeps its present words and needs scripts | Both pages carry the approved wording |
| `SEARCH_ENGINES=on` on the server, read when it starts | Every page asks search engines not to list it, and there is no sitemap | The two pages may be listed, each with one main address, and `/sitemap.xml` names them |

The second does nothing without the first. It belongs on the live server only: staging must never appear in search results. Robots may read pages even while they are off, because a robot that may not open a page never sees that the page asks not to be listed.

## Turning them on

1. The owner approves the wording, in the project and not here.
2. Add it as `apps/tracker/content/public-pages.json` in a pull request that says when it was approved. The build stops if a part is missing, unknown or too long. [`wording.mjs`](../apps/tracker/scripts/wording.mjs) lists the parts, and [the sample](../apps/tracker/tests/public-pages.sample.json) shows the shape.
3. Check that every sentence is still true, above all those about sign-in, deletion and what is not done yet ([security and privacy](security/SECURITY_AND_PRIVACY.md)).
4. After the live site runs that version and the owner agrees that people may find it, set `SEARCH_ENGINES=on` there and restart the tracker.

To turn them off again, revert the pull request or empty the setting. Search engines may take weeks to forget a page.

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
