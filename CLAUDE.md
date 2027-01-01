# Tool Tracker: read this first

@AGENTS.md

This file is the way in for Claude. It holds the rules for using the project's knowledge, not the knowledge itself.

## Before significant work

1. Read the [knowledge index](PROJECT_KNOWLEDGE_INDEX.md) and [launch status](docs/handoff/LAUNCH-STATUS.md).
2. Read what the business asked for: [requirements](docs/project/REQUIREMENTS.md) and the [decision register](docs/handoff/DECISION_REGISTER.md).
3. Read the [architecture](docs/architecture/ARCHITECTURE.md), and the [workflow](docs/project/WORKFLOWS.md) your change touches.
4. Check [where the three disagree](docs/project/RECONCILIATION.md). Your task may already be a known gap.

A typing error needs none of this. A change to behaviour, data, access or money needs all of it.

## Three sources of truth

| Truth | Question | Home |
| --- | --- | --- |
| Business | What should happen? | [Requirements](docs/project/REQUIREMENTS.md), [workflows](docs/project/WORKFLOWS.md) |
| Technical | What does happen? | The code and its tests, described in the [architecture pages](docs/architecture/ARCHITECTURE.md) |
| Decisions | Why? | [Decision register](docs/handoff/DECISION_REGISTER.md), [technical decisions](docs/knowledge/TECHNICAL_DECISIONS.md) |

**Code never changes a requirement.** When code and requirement differ, leave the requirement as it is, write the difference in the [traceability matrix](docs/project/TRACEABILITY.md), and either correct the code or ask the owner. Only a decision of the owner changes a requirement.

## When sources disagree

The higher one wins:

1. Requirements and decisions the owner approved
2. Current pages of the knowledge base
3. What the code was checked to do
4. Older discussions and pages marked HISTORICAL
5. Proposals nobody has decided on
6. Your own new ideas, which need approval

Say so when you depart from an established decision, and why. Never present a proposal as approved.

## Before you finish

- Update the pages your change affects, in the same pull request ([what to update](DOCUMENTATION_MAINTENANCE.md#what-to-update)).
- A new decision gets a line in the register. A question you could not answer goes under its [open questions](docs/handoff/DECISION_REGISTER.md#open-questions).
- Run `node deploy/scripts/docs-check.mjs`.
- Use exact words: designed, built, merged, on staging, checked, live. They are [different things](docs/project/GLOSSARY.md#building).

This repository is public. Private facts about the business stay in the owner's project files, never here.
