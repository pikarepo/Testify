# 10 — Risks, Ranked

Ranking is by likelihood × blast radius. Each risk has evidence, a mitigation, and the gate that proves it is handled.

## 1. Live schema drift is invisible to the migration ledger — CRITICAL

**Evidence**

- `migrations:apply --dry-run` → `0 of 30 pending`, no checksum drift.
- Live `profiles.role` is `text default 'user'`; migrations intend a `user_role` enum default `'student'`.
- Live `profiles.created_at` is `timestamp without time zone`; migrations intend `timestamptz`.
- Live `profiles.email` is nullable; migrations intend `not null`.
- Live extras `last_login`, `is_blocked`, `banned_until` are absent from migrations.
- `0001_init.sql:14` uses `create table if not exists`, so a pre-existing `profiles` table was never corrected.

**Impact:** a dump/restore or `pg_dump`-based migration silently carries the wrong identity schema. The execution agent may “fix” code to match the wrong DB instead of the domain.

**Mitigation:** baseline the **live** schema into a new, reviewed migration; explicitly correct `profiles` before any auth cutover; compare `information_schema` after replay.

**Gate:** the schema parity query in `11-verification.md` returns zero differences for all columns used by the repositories.

## 2. Auth identity cutover breaks every user-owned row — CRITICAL

**Evidence**

- `profiles.id` is referenced by 10 user-ID columns and many FK cascades (`03-database.md`).
- Supabase Auth owns `auth.users`; Better Auth generates its own user IDs by default.
- Existing sessions are Supabase JWTs and become invalid immediately.

**Impact:** attempts, responses, assignments, blocks, and enrollment-code attribution can detach or cascade-delete if IDs change.

**Mitigation:** preserve the existing UUIDs as Better Auth user IDs; do not create a parallel identity unless a mapping is explicitly built and verified. Invalidate sessions and require Google re-login.

**Gate:** for every user-ID column, `count(*) where id not in (select id from new_user_table)` is zero; a full FK integrity query returns zero orphans.

## 3. Profile role default and permissive policies are a live security bug — CRITICAL

**Evidence**

- `handle_new_user()` inserts no role (`0001_init.sql:73-89`).
- Live default is `'user'`; API accepts only `'student'`/`'admin'` (`middleware/auth.ts:57-59`).
- Live `profiles` has `Users can insert own profile` with `with_check (auth.uid() = id)` and no column restriction.
- The anon key is published in the OAuth URL (`auth.controller.ts:42-44`).

**Impact:** new Google users are locked out; a client that can reach PostgREST could insert a profile with an arbitrary role if the row is absent.

**Mitigation:** set the default and a check constraint, backfill `'user'`, remove starter policies, and let only the server-side app role write profiles.

**Gate:** inserting a new auth user yields `role = 'student'`; direct anon/authenticated insert/update attempts fail; no policy exists on `profiles` except an explicit deny-all.

## 4. Application layer is coupled to Supabase — HIGH

**Evidence**

- `catalog.app.service.ts:26` imports `getSupabaseAdmin`.
- `catalog.app.service.ts:618-626` updates `profiles` directly.
- `catalog.app.service.ts:102-104` constructs three repositories by default.
- `settings.app.service.ts:12`, `blocklist.app.service.ts:3`, `enrollment.app.service.ts:12`, `quiz.app.service.ts:30` import infrastructure.

**Impact:** swapping the driver requires touching application logic; tests cannot substitute ports; the integrity gate fails.

**Mitigation:** complete the port extraction in `02-architecture.md` before or in the same phase as the driver swap. Delete the application Supabase import.

**Gate:** the integrity grep in `02-architecture.md` returns empty for `packages/domain` and `apps/api/modules/*/application`.

## 5. Storage migration loses bytes or changes URLs — HIGH

**Evidence**

- One private bucket, `chapter-content`, with PDF/image/ZIP objects.
- DB stores exact object keys in `chapter_contents.storage_path`, `question_assets.image_path`, `question_assets.pdf_path`.
- Downloads are proxied; listings use 1-hour signed URLs.
- Object count/size is unknown; DB has 1 content row and 0 asset rows.

**Impact:** missing files, broken images/PDFs, orphaned objects, or links that expire differently.

**Mitigation:** inventory the bucket, copy byte-for-byte with checksums, preserve keys, keep the adapter interface, test all three upload types and the proxy.

**Gate:** object count and SHA-256 checksums match; every DB path resolves; upload/replace/delete tests pass.

## 6. SQL functions, triggers, and RPCs do not port cleanly — HIGH

**Evidence**

- `submit_attempt` and `import_catalog_bulk` are `SECURITY DEFINER` with `search_path = public`.
- `handle_new_user` fires on `auth.users`, which does not exist in plain Postgres.
- `midterm_overview` is a `security_invoker` view.
- `notify pgrst, 'reload schema'` is Supabase-specific (`0028:97`).
- Role guards reference `anon`, `authenticated`, `service_role`.

**Impact:** grading or catalog import fails after cutover; signup trigger never fires; view permissions differ.

**Mitigation:** recreate functions in a new migration against the new schema, move the signup hook to the Better Auth user table, remove/guard `notify pgrst`, and run against real Postgres.

**Gate:** direct SQL calls to all five RPCs succeed; a new auth user creates exactly one profile; `submit_attempt` rolls back on an invalid attempt.

## 7. Migration runner can target the wrong database or miss drift — HIGH

**Evidence**

- `scripts/apply-migrations.ts:42` uses `SUPABASE_DB_URL ?? DATABASE_URL`.
- The deploy workflow uses `SUPABASE_DB_URL` from `apps/api/.env`.
- The ledger is filename + checksum only; it does not compare live columns.
- PGlite verification uses a fake `auth.users` shim.

**Impact:** migrations apply to the wrong project, or “0 pending” gives false confidence while the schema differs.

**Mitigation:** require exactly one explicit `DATABASE_URL`, print a redacted database identity before applying, add a post-migration schema assertion, and add a real-Postgres verify target.

**Gate:** the runner prints the target host/database (no credentials), refuses if both URLs are set and differ, and the schema assertion passes.

## 8. Redis rate-limit configuration or fallback weakens limits — MEDIUM

**Evidence**

- Redis is the only shared limiter backend.
- Memory fallback is per-process and capped at 10,000 keys.
- Default `RATE_LIMIT_FAIL_OPEN=true`.
- No `maxmemory` policy is defined in the repo.

**Impact:** under memory pressure or a Redis outage, limits are weaker or unavailable; multi-instance deployments diverge.

**Mitigation:** 256 MB `noeviction`, monitoring, decide fail-open explicitly, keep the prefix/policy names, and test the fallback path.

**Gate:** `CONFIG GET maxmemory maxmemory-policy` matches the decision; a stopped Redis produces the documented behavior (fallback or 503).

## 9. Deployment cutover creates downtime or runs against the old DB — MEDIUM

**Evidence**

- The deploy workflow applies migrations before stopping the app, then restarts.
- It preflights Supabase via PostgREST.
- `start:api` loads `apps/api/.env`.
- The app and migration credentials can point at different databases.

**Impact:** the new build starts against Supabase, or the old build serves while the new schema is half-migrated.

**Mitigation:** maintenance window, one explicit DB target, rewrite the preflight, back up before cutover, and keep the previous release ready for rollback.

**Gate:** staging cutover completes with zero failed health checks; production has a rollback commit and a verified dump.

## 10. God files make the driver swap unreviewable — MEDIUM

**Evidence**

- `catalog.repository.ts` is 1,407 lines with 51 PostgREST sites.
- `catalog.app.service.ts` is 1,125 lines.
- `admin-catalog-view.tsx` is 3,525 lines.
- `attempt.repository.ts` is 758 lines.

**Impact:** a single mechanical rewrite hides behavior changes; review cannot prove parity.

**Mitigation:** split by aggregate and migrate one repository at a time with focused tests. Do not touch the admin UI during the data migration.

**Gate:** each split repository has a focused integration test and the public service contract is unchanged.
