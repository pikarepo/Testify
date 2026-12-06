# Testify — Supabase → Self-Hosted Migration Audit

**Audit date:** 2026-12-06
**Repository:** `pikarepo/Testify` (branch `main`, commit `5e533b1`)
**Scope:** inventory and migration planning only. No source changes, no dependency installs, no migration execution.
**Status:** audit complete, stopped at the human-decision gate.

## Verdict

**BLOCKED — reconcile live schema drift and the profile role default before any migration.**

The migration ledger reports all 30 files applied and `migrations:apply --dry-run` reports `0 of 30 pending`, yet the live `public.profiles` table does not match the schema the migrations and API assume. The live table has `role text default 'user'`, nullable `email`, `created_at timestamp without time zone`, and extra `last_login`, `is_blocked`, `banned_until` columns. It also carries six client RLS policies that appear nowhere in `supabase/migrations`. The signup trigger inserts no role, so a new Google user receives `'user'`, which the API rejects as an invalid role.

This is not a cosmetic difference. Migrating it as-is would carry a broken identity default, an unknown authorization model, and a schema that the checksum ledger cannot see.

## What this audit covers

- Every Supabase SDK, auth, PostgREST, RPC, storage, and test call site.
- The complete live `public` schema, foreign keys, functions, triggers, RLS state, and data volumes.
- The actual Google OAuth flow and token lifecycle.
- The Redis rate-limiter call sites and failure modes.
- Realtime and storage inventories.
- Dependency and environment contracts.
- The DDD layer state, file-size hotspots, and concrete refactor backlog.
- Ranked risks, verification gates, and the decisions only a human can make.

## File map

| File | Purpose |
|---|---|
| `00-README.md` | Verdict, method, and stop conditions |
| `01-inventory.md` | All Supabase/Auth/Storage/RPC call sites by layer |
| `02-architecture.md` | Real layer tree, OOP contract, violations, refactor backlog |
| `03-database.md` | Live tables, keys, FKs, functions, triggers, RLS, schema drift |
| `04-auth.md` | Google OAuth, bearer sessions, refresh/logout/delete, Better Auth constraints |
| `05-redis.md` | Every Redis call site, key shape, limits, failure behavior |
| `06-realtime.md` | Realtime inventory (none) |
| `07-storage.md` | `chapter-content` bucket, paths, signed URLs, limits |
| `08-dependencies.md` | Current packages and proposed replace/remove list |
| `09-environment.md` | Every env var classified KEEP / REPLACE / REMOVE / NEW |
| `10-risks.md` | Ranked risks with mitigations and gates |
| `11-verification.md` | Per-phase verification and rollback gates |
| `12-human-decisions.md` | Numbered decisions, options, recommendations, auto-resolved items |
| `13-checklist.md` | Execution checklist for the later agent |

`14-execution-prompt.md` is intentionally absent. It is generated only after the user answers `12-human-decisions.md`.

## Evidence conventions

- `path:line` references are against commit `5e533b1`.
- Live-schema statements come from read-only `information_schema` / `pg_catalog` queries against the database selected by the existing migration credentials.
- Counts are symbol hits, not unique files: `@supabase/*`, `getSupabaseAdmin`, and `getSupabaseAnon` all count.
- “Supabase hit” includes type-only imports and test fakes; `01-inventory.md` separates them.
- No credentials, connection strings, project refs, or user emails are reproduced in this folder.

## Hard stop

This audit does **not** authorize:

- installing packages,
- editing source files,
- changing `package.json`,
- applying or reverting database migrations,
- copying production data,
- touching `.env`,
- committing or pushing.

The next action is a human reply to `12-human-decisions.md`. Only then may `14-execution-prompt.md` be written. Execution happens in a different session after that file is approved.
