# 06 — Realtime Inventory

## Result

**None. Zero Supabase Realtime subscriptions.**

Searches performed across the repo:

```text
realtime
postgres_changes
.channel(
subscribe(
```

Findings:

- `realtime` appears only in `bun.lock` as the transitive `@supabase/realtime-js` package.
- `.channel(` / `postgres_changes` appear nowhere.
- `subscribe(` appears only in the local theme adapter:
  - `packages/frontend/adapters/theme/theme-adapter.registry.ts:17`
  - `packages/frontend/adapters/theme/theme-adapter.web.ts:114`
  - `packages/frontend/adapters/theme/theme-adapter.interface.ts:14`
  - `packages/frontend/modules/theme/theme.hook.ts:15`

Those are browser event listeners, not Supabase Realtime.

## Decision

**Dropped automatically.** There is nothing to migrate, preserve, or replace. The execution prompt does not need a Realtime phase.

## Verification for the execution agent

```bash
grep -rnE "postgres_changes|\.channel\(|@supabase/realtime" \
  apps packages --include='*.ts' --include='*.tsx' \
  --exclude-dir=node_modules --exclude-dir=.next
```

Expected: empty. If a new subscription appears before execution, stop and add it to `12-human-decisions.md`; do not invent a replacement transport.
