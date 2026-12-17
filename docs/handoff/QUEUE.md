# Routine work queue

Take the first unfinished item after confirming it still applies in code. One PR at a time. Mark completed work here with evidence. If a task would change access, schema, dependencies or public API, leave it pending for a decision.

- [x] Improve the empty category state in the tool editor. The editor now separates loading, failed, empty and ready category states, retries in place without clearing its draft, and blocks saves until category choices are available. Covered by the category editor state regression test in the automation PR from 2026-12-16.
- [x] Make the scope of tool search clear when the returned list reaches the server limit. The tool list now explains that its search and filters apply to at most the 100 most recently added loaded tools, without claiming additional records exist. Covered by limit and below-limit regression cases in the web filter test.
- [ ] Check keyboard navigation and accessible names in the tool editor. Fix a verified issue and test it without changing saved fields or adding dependencies.

After the queue, prefer verified regressions, missing tests for current behavior and corrections to user help. Never invent a feature to keep busy. Hold collection ownership, deletion rights, multi-tenant identity and production changes for the owner.
