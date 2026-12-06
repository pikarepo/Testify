# 13 — Execution Checklist

Tick every item. A phase gate failing twice stops execution.

## Phase 0 — Preflight

- [ ] Confirm the user approved `14-execution-prompt.md`.
- [ ] Confirm the branch (not `main`, or explicit approval).
- [ ] `git status --short` is clean apart from approved migration files.
- [ ] Record the source commit SHA.
- [ ] Run the integrity grep and record the known violations.
- [ ] Confirm `DATABASE_URL` and `SUPABASE_DB_URL` are not both set to different targets.
- [ ] Take a source dump and record its checksum.
- [ ] Confirm the old app is still serving and the rollback path exists.

**Gate:** baseline typecheck/test/migrations:verify pass; source dump exists.

## Phase 1 — Dependencies

- [ ] Add `pg` + `@types/pg` only in `apps/api`.
- [ ] Add `better-auth` in `apps/api`.
- [ ] Add the chosen storage SDK only if decision 6 is S3.
- [ ] Pin exact versions and commit `bun.lock`.
- [ ] Do not remove `@supabase/supabase-js` yet.
- [ ] Do not add a direct ORM; Better Auth's transitive Kysely is accepted.

**Gate:** `bun install --frozen-lockfile` clean; dependency-direction check clean.

## Phase 2 — Local Postgres + Redis

- [ ] Provision Postgres and a dedicated database/role.
- [ ] Provision Redis with the chosen `maxmemory`/policy.
- [ ] Add `DATABASE_URL`, `REDIS_URL` to `.env.local` (never production `.env`).
- [ ] Verify `pg_isready` and `redis-cli PING`.
- [ ] Rewrite `scripts/apply-migrations.ts` to require one explicit URL and print a redacted target identity.
- [ ] Add a post-migration schema assertion.

**Gate:** Gate 2 passes; runner refuses ambiguous targets.

## Phase 3 — Better Auth

- [ ] Add the Better Auth schema/tables.
- [ ] Configure Google provider and callback URL.
- [ ] Preserve existing `profiles.id` values as Better Auth user IDs.
- [ ] Set `profiles.role` default to `'student'` and constrain to `student|admin`.
- [ ] Replace `handle_new_user` with the Better Auth user hook.
- [ ] Replace `/auth/google`, `/auth/refresh`, `/auth/logout`, `/auth/me` internals.
- [ ] Replace the Supabase admin test helpers.
- [ ] Invalidate all old sessions.
- [ ] Remove the login-CSRF limitation by adding state/PKCE.

**Gate:** Gate 3 passes; new user = `student`; old session rejected.

## Phase 4 — Schema + domain

- [ ] Baseline the live schema into a reviewed forward migration.
- [ ] Fix `profiles` columns (`role`, `email`, `created_at`).
- [ ] Drop starter `profiles` policies.
- [ ] Port `handle_new_user`, `submit_attempt`, `import_catalog_bulk`, `catalog_question_counts`, `catalog_question_stats`, `consume_class_enrollment_code`.
- [ ] Recreate `midterm_overview`.
- [ ] Remove `notify pgrst`.
- [ ] Split `catalog.repository.ts` and `catalog.app.service.ts`.
- [ ] Remove `catalog.app.service.ts` Supabase import and default repository construction.
- [ ] Add ports for catalog, assignments, assets, midterms, profiles, settings.
- [ ] Keep the public service/API contracts unchanged.

**Gate:** Gate 4 and Gate 9 integrity grep pass.

## Phase 5 — RLS and roles

- [ ] Keep RLS enabled with no permissive policies.
- [ ] Revoke anon/authenticated from all public tables and RPCs.
- [ ] Grant only the app DB role.
- [ ] Verify browser-like roles cannot read attempts/responses.
- [ ] Remove the starter profile policies.

**Gate:** Gate 5 passes; direct anon insert/update fails.

## Phase 6 — Redis rate limiting

- [ ] Point `REDIS_URL` at the new instance.
- [ ] Keep prefix `physics:rl` and policy names.
- [ ] Configure 256 MB `noeviction`.
- [ ] Verify all policies and headers.
- [ ] Test fail-open true/false.
- [ ] Document multi-instance behavior.

**Gate:** Gate 6 passes.

## Phase 7 — Storage

- [ ] Inventory the `chapter-content` bucket (count/bytes/checksums).
- [ ] Implement the chosen backend behind `ContentStorage`.
- [ ] Copy objects byte-for-byte, preserving keys.
- [ ] Verify checksums.
- [ ] Test PDF/image/ZIP upload, signed URL, download proxy, replace, delete.
- [ ] Keep the source bucket until rollback closes.

**Gate:** Gate 7 passes; object count and checksums match.

## Phase 8 — Browser/application verification

- [ ] Student practice, graded test, question bank, topics, study content, results.
- [ ] Admin catalog, users, settings, enrollment codes, analytics.
- [ ] Guest class-code access and offline content.
- [ ] Sign-in, refresh, logout, blocked user, deleted user.
- [ ] Attempt start/resume/autosave/submit/abandon.
- [ ] Midterm current-scope behavior.
- [ ] Mobile/narrow viewport smoke check.

**Gate:** no regression in the six student routes; no console auth errors.

## Phase 9 — Build + audit

- [ ] `bun run build` passes.
- [ ] `bun run typecheck` passes.
- [ ] `bun test` passes (record skips).
- [ ] `bunx tsc --noEmit -p apps/web/tsconfig.json` passes.
- [ ] Integrity grep is empty.
- [ ] `git diff --check` clean.
- [ ] No `@supabase` import remains in app/domain.
- [ ] No secret in any doc or diff.

**Gate:** all of the above; otherwise stop.

## Phase 10 — Report

- [ ] Commit SHA and changed files.
- [ ] Dependency diff.
- [ ] Source/target row counts.
- [ ] Schema diff result.
- [ ] Auth result.
- [ ] Storage checksum result.
- [ ] Redis policy.
- [ ] Skipped tests and reasons.
- [ ] Rollback command.
- [ ] Remaining human tasks.

**Gate:** user accepts the report before the old database/bucket is deleted.

## Stop conditions

Stop immediately and report if:

- `DATABASE_URL` and `SUPABASE_DB_URL` point at different databases,
- a migration checksum mismatch appears,
- the source and target row counts differ without an approved reason,
- `profiles.role` is not `student|admin`,
- any user-ID FK orphans exist,
- the integrity grep is non-empty after Phase 4,
- an auth user cannot sign in after cutover,
- a storage checksum differs,
- a secret appears in a diff or doc.
