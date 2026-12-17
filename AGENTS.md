# ToolTrack working agreement

Read [the handoff](docs/handoff/README.md), status, decisions and queue before changing code. Work in WB-DevWorld/Tool-Tracker. Check both remote heads and active PRs. Historical imports and unfinished branches are references only.

Deliver one usable, reversible improvement at a time. Include a regression test for changed behavior, test evidence and a rollback note. Maintain the handoff where state changes. Never commit private data or credentials. Do not disable checks or bypass reviews. Keep experiments off the main path.

Use branches off staging and PRs. Follow [the release policy](docs/DEVELOPMENT-RELEASE-POLICY.md). Pause scheduled or unattended changes if docs/handoff/PAUSED exists on either long-lived branch; owner-directed work recorded in the decision log continues. Request a decision for changes to access, ownership, stored data, public contracts, costs, live environments or product direction.
