# Contributing

Read the [working agreement](AGENTS.md) first; it is binding. This page is the short practical version, for people and AI agents alike.

1. **Set up** with the [development guide](docs/engineering/DEVELOPMENT.md).
2. **Choose work** from the [queue](docs/handoff/QUEUE.md). Check open pull requests, so that two people do not build the same thing.
3. **Look up the rule.** Search the [decision log](docs/handoff/DECISIONS_LOG.md) and the [knowledge index](PROJECT_KNOWLEDGE_INDEX.md) before you design.
4. **Branch from `staging`.** Keep it to one usable, reversible change.
5. **Test it** as described in [Testing](docs/engineering/TESTING.md).
6. **Update the documents in the same pull request.** [Documentation maintenance](DOCUMENTATION_MAINTENANCE.md) says which.
7. **Open a pull request to `staging`** and fill in the template: what and why, tests and the way back, and all ten [quality gate](docs/quality/QUALITY-GATE.md) lines.
8. **Merge when the required checks are green** and the branch is current. Come back and confirm that it merged, then that staging took it.

Before you push:

```bash
pnpm lint && pnpm typecheck && pnpm test
node --test deploy/tests/*.test.mjs
```

**Ask the owner first** about access, ownership, stored data, public contracts, cost, live environments and product direction.

**Never** commit private data or credentials, weaken a check to get a green result, force-push a shared branch, or run a test against staging or production.

Commit messages and pull request titles are one plain sentence that says what changes. The repository has no licence file yet, so ask the owner before reusing its code elsewhere.
