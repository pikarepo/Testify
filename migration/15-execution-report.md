# 15 — Execution Report

Date: 2026-12-07
Branch: `migration/supabase-off`
Source commit at start: `5e533b1`

This is an interim report. It records completed phase gates and current blockers; it is not the final cutover report.

## Phase 0 — Preflight and live security fix

The live `pg_policies`/`pg_trigger` check found six `public.profiles` policies, including:

- `Users can insert own profile` — `INSERT`, `WITH CHECK (auth.uid() = id)`
- no non-internal trigger on `public.profiles`
- `auth.users` had only the `AFTER INSERT` trigger `on_auth_user_created` → `handle_new_user`

This met the locked stop condition: the insert policy existed and no `BEFORE INSERT` trigger pinned `role`.

The user approved fixing the live database first. The following live changes were applied in one transaction:

- dropped the six starter policies
- set `public.profiles.role` default to `'student'`
- changed any null/invalid role to `'student'`
- added and validated `profiles_role_check CHECK (role in ('student', 'admin'))`

Verified after the change: 0 policies, role default `'student'`, 1 admin / 3 students, constraint present.

## Phase 1 — Dependencies

Installed exact versions in `apps/api`: `pg@8.23.1`, `@types/pg@8.23.1` (dev), `better-auth@1.7.29`.
`bun install --frozen-lockfile` passes; no direct ORM dependency was added. Better Auth's transitive Kysely remains accepted and is documented in `08-dependencies.md`.

## Phase 2 — Local Postgres and Redis

Postgres 16.15 runs on `127.0.0.1:5432` (`.local/postgres`, data in `.local/pgdata`); database `testify_dev`.
Redis runs on `127.0.0.1:6379` with `maxmemory 268435456`, `maxmemory-policy noeviction`, persistence off.
`.env.local` holds the migration variables and is git-ignored; `apps/api/.env` was not read or modified.

The migration runner now refuses ambiguous targets: if `SUPABASE_DB_URL` and `DATABASE_URL` both exist and differ, it exits before any DDL. It prints a credential-free target identity before applying. Verified by running it with two different URLs (exit 1, refusal message).

## Phase 3 — Better Auth, cookies, preserved UUIDs

Committed locally as `8ce1d15 Replace Supabase auth with Better Auth cookie sessions` (34 files).
Better Auth owns `public.user`, `session`, `account`, `verification`; auth is an httpOnly cookie and the `physics-test-session` localStorage path is gone. Existing profile UUIDs are preserved.

## Phase 4 — Schema baseline, domain entities, repository split

### Baseline and forward migrations

- `migration/baseline/replayed-schema.sql` (2,842 lines, schema-only) is a replay of `0001`–`0029`, not a live dump. The live dump was unavailable in this environment.
- `supabase/migrations/0030_reconcile_profiles.sql` drops the `auth.users` FK, converts `role` to `text DEFAULT 'student'` with `profiles_role_check`, makes `email NOT NULL`, normalises `created_at` to `timestamptz`, and keeps the live-only columns `last_login`, `is_blocked`, `banned_until` (user decision: keep).
- `supabase/migrations/0031_better_auth_functions.sql` re-points `handle_new_user` at `public."user"` and asserts the ported functions/view exist. `notify pgrst` is gone.

### Repository ports (`pg` + hand-written SQL)

Ported through `apps/api/lib/db.ts` (`query`, `queryOne`, `execute`, `transaction`) and `db-errors.ts`:

- auth profile + blocklist, settings, analytics responses, enrollment
- catalog midterm, assignment, question-asset
- attempt façade over write/query/review repositories; `submit_attempt` remains a PostgreSQL function behind `attempt/application/ports/AttemptSubmission.ts`
- catalog split into `semester`, `subject`, `chapter`, `topic`, `question`, `chapter-content`, `catalog-import` plus a façade

Phase 4 gate verified: 20 tables + `midterm_overview`; `profiles.role` default `student`; every repository ≤200 lines; zero `.from(` in repositories; exactly one `submit_attempt` call site; integrity grep empty.

## Phase 5 — RLS and authorization

`supabase/migrations/0032_rls_lockdown.sql` (applied, ledger 34/34):

- drops the six starter `profiles` policies (idempotent)
- enables RLS on every public table
- revokes `anon` and `authenticated` table privileges and function execution when those roles exist

Verified on `testify_dev`:

```text
policies=0
rls_tables=25
anon_select=false
auth_select=false
```

No per-user `auth.uid()` policies were recreated. Ownership checks remain in the application services (attempt, analytics, catalog), which read `userId` from the existing context.

## Phase 6 — Redis rate limiting

The Lua sliding-window implementation moved unchanged into a module behind a port:

```text
apps/api/modules/rate-limit/
  application/ports/rate-limiter.ts
  infrastructure/memory-rate-limiter.ts
  infrastructure/redis-rate-limiter.ts
  presentation/rate-limit.middleware.ts
  presentation/strict-login-rate-limit.ts
```

- Three buckets per request (policy, shared per-IP, shared overall), identical headers, `physics:rl` prefix, policy names, memory fallback and fail-open/fail-closed behavior are preserved.
- `ioredis` appears only in `lib/redis.ts` and `rate-limit/infrastructure`; application and presentation are clean.
- Strict sign-in limiter: 5 attempts per IP per 15 minutes on a separate `login` key, mounted on `/api/auth/google` and `/api/auth/sign-in/*`.
- Redis config verified: `maxmemory 268435456`, `maxmemory-policy noeviction`.
- `apps/api/middleware/__tests__/rate-limit.test.ts`: 5 pass, including the sixth-attempt 429.

## Phase 7 — Storage

- `ContentStorage` port at `catalog/application/ports/content-storage.ts`.
- `LocalContentStorage` at `catalog/infrastructure/storage/local-content-storage.ts` writes byte-for-byte beneath `STORAGE_ROOT` (default `.local/storage` in dev), preserving the old key layout `{folder}/pdf|images|archives/{uuid}.ext`.
- Upload limits and MIME rules are unchanged. Filesystem errors are logged; clients still receive the safe `BadRequestError` messages.
- `signedUrl` now returns a one-hour `hono/jwt` capability URL (`/api/content/signed?token=…`); `GET /api/content/signed` streams the file with its content type. No public static alias was added.
- Metadata stays in `chapter_contents` / `question_assets`; no `files` table.
- Round-trip test covers upload, byte-identical download, signed-token verification, invalid token, removal, and traversal rejection. `content-storage.ts` and all Supabase storage calls are deleted.

## Phase 9 — Build and audit

```text
bun run build                                   pass
bun run typecheck                               pass
bunx tsc --noEmit -p apps/web/tsconfig.json     pass
bun test                                        246 pass / 4 skip / 0 fail
git diff --check                                clean
integrity grep (domain + application)           empty
pg in domain/application                        empty
dist bundle @supabase hits                      0
```

`@supabase/supabase-js` is removed from `apps/api/package.json` and the lockfile; `apps/api/lib/supabase.ts` and `supabase-errors.ts` are deleted.

Changed/new backend files over 200 lines (existing, grandfathered):

| Lines | File |
|---:|---|
| 1,135 | `apps/api/modules/catalog/application/catalog.app.service.ts` |
| 533 | `apps/api/modules/catalog/presentation/catalog.controller.ts` |
| 223 | `scripts/apply-migrations.ts` |
| 380 / 237 / 186 | existing test files touched by the repository split |

All new files are ≤200 lines (largest: local storage adapter, 191).

### Dependency audit

`cross-spawn` was pinned to `7.1.2` via a root override, clearing 1 critical and 2 high dev-only advisories. One low advisory remains:

- `minimatch@11.0.9`, nested under `@typescript-eslint/typescript-estree`, dev-only (ESLint). The fixed `11.0.10` is published, but Bun keeps the nested lock entry; forcing it requires regenerating the lockfile or an upstream release. Not a runtime/production path.

## Phase 8 — Not executed

Browser verification was not run: Chrome is not installed in this environment and Google OAuth credentials remain placeholders. The Bun test suite substitutes for the non-visual cases only. Student/admin routes, mobile viewport, and live Google sign-in are unverified in a browser.

## Remaining blockers and human tasks

1. **Google OAuth (blocking production sign-in):** create the web client and register `https://<domain>/api/auth/callback/google`; set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`.
2. **`BETTER_AUTH_SECRET`** must be a real high-entropy value in production; the storage adapter falls back to a dev-only signing secret when it is absent.
3. **Source data parity:** no live Supabase credentials are available in this environment, so source/target row-count parity was not re-measured here. The earlier audit counts remain the reference.
4. **Content bucket copy:** `chapter-content` object inventory and byte-for-byte copy/checksums are blocked on source storage credentials. The local adapter and signed-URL path are ready; DB keys are unchanged.
5. **Cutover window and rollback:** keep the old database/bucket until Gate 10; rollback is the previous commit plus the previous env.
6. **Phase 8 browser pass** once Chrome and Google credentials exist.

## Push status

Nothing was pushed. `origin/main` remains at `5e533b1`; no remote branch was created for `migration/supabase-off`.
