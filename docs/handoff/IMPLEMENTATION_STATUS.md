# Implementation status

## Direction change, 2026-12-17

- The Tool Tracker v0.3 frontend is the product frontend. It runs entirely in the browser (IndexedDB) with sample data and simulated roles, sign-in and files. It is being brought into this repository as `apps/tracker`. See the decision log and queue.
- Known issues carried forward: public collections can be edited or deleted by any signed-in user; the tools API returns at most the 100 newest tools; sign-up has no email verification or password reset.
- No WB hosted environment exists yet. Staging needs a server and owner-provided credentials before deployment flags are enabled.

## WB transition, 2026-12-15

Imported main 7c0db72 and staging 3387126 shared the v0.1.4 source tree. Use the current WB heads and their Actions results to determine what passed subsequently. A source promotion is independent of a hosted release.

- Available scope covers authentication, personal tools, categories, department tags, private and public collections, and tool links. The broader records platform, billing and renewal automation remain future work.
- Current list/search coverage is bounded. Public collection permissions are broad. Do not rely on public collections for confidential records. Hold the collection-owned-tools work pending an ownership and migration decision.
- WB workflows cover source and image checks, synthetic restore, local restart and checkpoint packaging. Live WB hosting, environment reviewers, applied protection rules, off-server backup, registry access and the first WB signed release require independent evidence. Legacy release artifacts belong to their original signer.
- Next routine work is in [the queue](QUEUE.md). For each completed slice record the change, test and reversal here or in its linked PR. Use a separate secure operations log for actual backup locations and credentials.
