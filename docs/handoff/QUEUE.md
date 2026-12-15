# Routine work queue

Take the first unfinished item after confirming it still applies in code. One PR at a time. Mark completed work here with evidence. If a task would change access, schema, dependencies or public API, leave it pending for a decision.

- [ ] Improve the empty category state in the tool editor. Distinguish empty data from a failed request, preserve form input and prevent an invalid save. Cover the state with a regression test.
- [ ] Make the scope of tool search clear when the returned list reaches the server limit. Do not claim more records exist without proof. Test the limit and below-limit states.
- [ ] Check keyboard navigation and accessible names in the tool editor. Fix a verified issue and test it without changing saved fields or adding dependencies.

After the queue, prefer verified regressions, missing tests for current behavior and corrections to user help. Never invent a feature to keep busy. Hold collection ownership, deletion rights, multi-tenant identity and production changes for the owner.
