# Decision log

## 2026-12-15

- Continue from the shared stable source in WB. Keep the imported history and tags intact. Reuse the module boundary check without adopting the unfinished data model.
- Keep the modular monolith, public module entry points, existing auth and same-origin proxy. Work in small complete increments. Defer breaking API, schema, identity and sharing policy changes to a product decision.
- Validate releases with a real disposable database, images, restart and restore. Package the Git revision so work can resume without a hosted deployment. Preserve data independently.
- Routine work may be merged after evidence and review under the [policy](../DEVELOPMENT-RELEASE-POLICY.md). Deploy to isolated runners automatically. Treat remote hosting as a separate activation. Retire the historical backup waiver.
