# Tool Tracker frontend

The product frontend: Next.js, exported to static files, served by [`scripts/serve.mjs`](scripts/serve.mjs), which also forwards sign-in and `/api/v2` to the API.

One setting at build time makes two products. **Always say which one you tested.**

| Build | Command, from the repository root | Data |
| --- | --- | --- |
| Demonstration | `pnpm dev:tracker` or `pnpm build:tracker` | Samples, in the browser |
| Real accounts | `NEXT_PUBLIC_TRACKER_STORE=server pnpm build:tracker`, then `pnpm --dir apps/tracker start` | The API ([setup](../../docs/engineering/DEVELOPMENT.md#run-the-real-product)) |

| You want | Read |
| --- | --- |
| How it is put together | [Architecture](../../docs/architecture/ARCHITECTURE.md#the-tracker) |
| How it should look, speak and behave | [Design reference](docs/experience.md) |
| Tests | [Testing](../../docs/engineering/TESTING.md) |
| What real accounts can see | [`lib/features.ts`](lib/features.ts) |

## The v0.3 frontend review (HISTORICAL)

The owner chose this v0.3 build as the product frontend on 17 December 2026. It was imported from frontend evaluation 0.3.0 (source revision `c33a853532c798f223f27447afd09b8810571da0`). Everything below describes that review build. It is still a good tour of the demonstration, but its statements about storage, sign-in and the server are out of date.

Version 0.3.0 · 17 December 2026 · Independent Next.js frontend review · Phase 6

Read the [v0.3 review guide](docs/review-v03.md). Start in **Studio North** with sample tools, plans, payments and records. Switch to **Personal** for a blank workspace with seven starter forms. To see the public introduction choose **Sign out** in the profile menu. The sample session can be reopened in this browser.

**Use invented data only.** This evaluation stores entries and uploaded files in the browser. Anyone with this browser profile can reopen them. Device cleanup can erase them. Sign-in, sharing, DonLoft, reminders and payment recording are demonstrations. No money moves and nobody receives a message.

Compare [v0.2](https://tool-tracker-v02-wb-4rp.elated-stone-6921.chatgpt.site) or [the original v0.1 preview](https://tool-tracker-wb-review-7rt.elated-stone-6921.chatgpt.site). Use separate origins or browser profiles for different releases. The new workspace uses a separate local database. Earlier entries are not migrated automatically.

### Open the portable copy

Extract the entire ZIP. With Node.js 24, open a terminal in the extracted Tool-Tracker-v0.3 directory and run the following command. The included export needs no package installation.

```sh
node scripts/preview.mjs
```

Open [Tool Tracker](http://127.0.0.1:4173/) in a browser. The export needs HTTP at the site root. Stop it with Ctrl+C. Use a separate browser profile to start fresh without disturbing another review.

| Route | Explore |
|---|---|
| `/#/overview` | Compare active monthly cost with recorded payments |
| `/#/tools` | Filter by multiple departments, import a CSV and undo the import |
| `/#/subscriptions` and `/#/renewals` | Settle a bill in parts, pin a local file and inspect payment history |
| `/#/expenses` | Open Generator fuel, settle the remaining balance, import a sheet or compare projections with cash |
| `/#/records` | Compare versions of Generator inspection or add a visit to Studio air conditioner |
| `/#/calendar` | Inspect upcoming payments, maintenance, deadlines and completed occurrences |
| `/#/templates` | Preview a form, duplicate it or design your own |
| `/#/insights` | Compare categories, departments, cost forecasts and recorded spending |
| `/#/team` and `/#/explore` | Change sample roles, review a submitted visit or share a collection within Studio North |
| `/#/files` | Try the DonLoft file experience and return to Tracker |
| `/#/welcome` | See public entry and enter the sample workspace |

The [walkthroughs](docs/experience.md) include expected results. The [QA log](docs/handoff/IMPLEMENTATION_STATUS.md) distinguishes verified behavior from follow-up tests.

For an unencrypted backup of test data use **Settings → Backup and restore**. Restore replaces one workspace after a checked preview. The app source ZIP has only fresh fixtures. Saved views and appearance are local to the current browser. Old sharing links are disabled on restore.

### Develop and verify

This app is the `tracker` package of the ToolTrack pnpm workspace. Install once from the repository root with `pnpm install --frozen-lockfile`, then run these from this directory. No credentials or environment variables are required for this build.

```sh
pnpm run verify
pnpm run preview
```

The [verification output](docs/handoff/verification-v03.txt) includes the 131 test results. The verification command checks strict TypeScript, runs the tests, exports the static application and exercises the generated service worker against the actual assets. For development use `pnpm run develop`. Only the production build registers the worker. When reviewing changes on a previously used origin, close older tabs and reload to pick up a waiting worker.

### Release contents

The ZIP also contains `SHA256SUMS` for the files and `REVISION.txt` for the source commit. On Linux, run `sha256sum --quiet -c SHA256SUMS` before modifying or rebuilding the extracted files.

### Deliverable index

The [v0.3 guide](docs/review-v03.md) describes this release. See the [v0.2 guide](docs/review-v02.md) for earlier behavior. The [v0.1 audit](docs/audit-v01.md) explains why this version was built. The 39-source inventory, research, original roadmap, service design and OpenAPI proposal below are preserved from v0.1. Backend contracts still require reconciliation with WB.

| Brief | Material | Location |
|---|---|---|
| 1, 4, 5, 6 | Product intelligence, positioning, requirements, priorities and roadmap | [Product](docs/product.md) |
| 2 | Historical requirements, decisions and evidence | [Register](docs/history.md) (the 39-source inventory stays private) |
| 3 | Competitive evidence for tracking and the supporting file experience | [Tracker research](docs/tracker-research.md), [File research](docs/drive-research.md) |
| 7, 8, 11 | Navigation, user journeys, workflows and design system | [Experience](docs/experience.md) |
| 9 | Ecosystem participants, authority and handoffs | [Integration map](docs/ecosystem.md) |
| 10, 13, 14, 16 | Technical architecture, proposed backend, PostgreSQL design, deployment and operations | [Engineering](docs/engineering.md), [OpenAPI draft](docs/openapi.json) |
| 12 | Next.js frontend, sample media, production export and verification | `app/`, `components/`, `lib/`, `public/`, `out/` in the ZIP, `scripts/` and `tests/` |
| 15, 17 | QA plan, results, known limitations and decisions | [Implementation status](docs/handoff/IMPLEMENTATION_STATUS.md), [Decision log](docs/handoff/DECISIONS_LOG.md), [Roadmap](docs/product.md) |

For continuity, begin with [the handoff](docs/handoff/README.md). See [sample media](ASSETS.md) and [brand credits](BRANDS.md) for attribution. The source and build are separate from WB-DevWorld/Tool-Tracker. No production data, private repository archive or access credentials are included.
