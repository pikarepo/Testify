# 15 — Execution Report

Date: 2026-12-06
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

- dropped the six starter policies: `No client delete`, `No client insert`, `No client update`, `Users can insert own profile`, `Users can read own profile`, `Users can view own profile`
- set `public.profiles.role` default to `'student'`
- changed any null/invalid role to `'student'`
- added and validated `profiles_role_check CHECK (role in ('student', 'admin'))`

Verified after the change:

- policies on `public.profiles`: **0**
- role default: **`'student'`**
- roles: **1 admin, 3 students**
- constraint: **present and validated**

The live fix is not yet captured as a forward migration. Phase 4 must add it so a fresh install matches the live database.

## Phase 1 — Dependencies

Installed exact versions in `apps/api`:

- `pg@8.23.1`
- `@types/pg@8.23.1` (dev)
- `better-auth@1.7.29`

`bun run --cwd apps/api typecheck` passes. `bun install --frozen-lockfile` passes.

`better-auth@1.7.29` declares Kysely and its Drizzle/Prisma/Kysely/Mongo adapters as direct dependencies. The user chose to keep the maintained package rather than hand-roll auth. The accepted rule is:

- no direct ORM dependency in any workspace
- no ORM import in `packages/domain` or `apps/api/modules/*/application`
- app data access remains `pg` + hand-written SQL

Gate 1 was updated to check the direct manifest and source imports, not `node_modules` transitive packages.

## Phase 2 — Local Postgres and Redis

Postgres 16.15 (Ubuntu 24.04 package) was extracted into `.local/postgres/`, initialized at `.local/pgdata`, and started on `127.0.0.1:5432`. Database `testify_dev` exists.

Redis was already running on `127.0.0.1:6379`. Runtime configuration is now:

- `maxmemory 268435456` (256 MB)
- `maxmemory-policy noeviction`
- `appendonly no`
- `save ""` (persistence off)

`.env.local` was created with the migration variables and mode `600`. It is ignored by git. `apps/api/.env` was not modified. Google credentials are placeholders.

Gate 2 passed:

- `pg_isready` reports accepting connections
- `testify_dev` queries return PostgreSQL 16.15
- Redis returns `PONG` with the expected memory policy

## Current blockers

1. **Phase 3 — Google OAuth:** `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are placeholders. The Google Cloud Console callback registration is still a human task.
2. **Phase 4 — live-only columns:** keep or drop `last_login`, `is_blocked`, `banned_until`; this decision remains open.
3. **Phase 4 — live schema corrections:** capture the Phase 0 policy/role fix and the remaining live schema drift as forward migrations.

No push to `main` or a protected branch has been performed.
