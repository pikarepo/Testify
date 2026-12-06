# 11 — Verification and Gates

Every phase in the execution prompt must end with one of these gates. A gate that fails twice stops execution.

## Baseline commands

Run from the repo root on the migration branch.

```bash
git status --short
bun run typecheck
bun test
bun run migrations:verify
git diff --check
```

Expected today (audit baseline):

- `git status` clean before work.
- typecheck exit 0.
- `243 pass, 4 skipped, 0 fail` at audit time; the count will grow.
- `migrations:verify` passes fresh install and replay.
- `git diff --check` exit 0.

## Gate 0 — Preflight

```bash
git branch --show-current
git status --short
grep -rnE "drizzle-orm|ioredis|better-auth|@supabase|from ['\"]pg['\"]" \
  packages/domain apps/api/modules/*/application
```

Pass criteria:

- branch is not `main` (or the user explicitly approved working on `main`),
- working tree is clean or only the approved migration branch changes exist,
- the integrity grep returns only the two known `catalog.app.service.ts` hits, which Phase 4 must remove.

## Gate 1 — Dependencies

```bash
bun install --frozen-lockfile
node -e 'const p=require("./apps/api/package.json"); const bad=["drizzle-orm","drizzle-kit","prisma","@prisma/client","kysely"].filter((n)=>p.dependencies?.[n]||p.devDependencies?.[n]); if(bad.length){console.error(bad);process.exit(1)}'
grep -rnE "drizzle-orm|prisma|kysely" packages/domain apps/api/modules/*/application
bun pm ls --all | grep -E "@supabase|better-auth|ioredis| pg@"
```

Pass criteria:

- lockfile is consistent,
- `pg`/`better-auth` are present only after the approved phase,
- `@supabase/supabase-js` is still present until the final removal phase,
- no direct ORM dependency and no ORM source import; Better Auth's transitive Kysely adapters are accepted and expected.

## Gate 2 — Postgres and Redis

```bash
pg_isready -d "$DATABASE_URL"
psql "$DATABASE_URL" -c 'select current_database(), current_user, version();'
redis-cli -u "$REDIS_URL" PING
redis-cli -u "$REDIS_URL" CONFIG GET maxmemory maxmemory-policy
```

Pass criteria:

- Postgres accepts connections and `current_database()` is the intended DB,
- Redis returns `PONG`,
- memory policy matches decision 4.

If `DATABASE_URL` and `SUPABASE_DB_URL` both exist and differ, **stop**; the runner must not guess.

## Gate 3 — Auth

```bash
bun test apps/api/tests/auth*.test.ts
curl -i "$APP_URL/api/auth/google?next=/"
```

Pass criteria:

- `/auth/google` redirects to the Google/Better Auth authorize URL,
- the callback returns to `/` or `/admin` only,
- a new user gets `profiles.role = 'student'`,
- `/auth/me` returns the profile for a valid session,
- logout revokes the session,
- a blocked user is rejected on both request and refresh,
- no Supabase URL remains in the auth path.

## Gate 4 — Schema and data parity

Compare live source and target with the same query. This is the core gate.

```sql
-- Columns used by the repositories
select table_name, column_name, data_type, is_nullable, column_default
from information_schema.columns
where table_schema = 'public'
  and table_name in (
    'profiles','attempts','attempt_responses','semesters','classes','subjects',
    'class_subjects','chapters','topics','questions','chapter_contents',
    'midterms','midterm_subjects','midterm_chapters','blocked_users',
    'quiz_assignments','quiz_assignment_topics','question_assets',
    'security_settings','class_enrollment_codes'
  )
order by table_name, ordinal_position;
```

Pass criteria:

- the target has every column the code reads/writes,
- `profiles.role` default is `'student'` and constrained to `student|admin`,
- `profiles.email` is `not null`,
- `profiles.created_at` is `timestamptz`,
- no starter `profiles` policies remain,
- row counts match the source for every table:

```sql
select 'profiles' t, count(*) from profiles
union all select 'attempts', count(*) from attempts
union all select 'attempt_responses', count(*) from attempt_responses
union all select 'semesters', count(*) from semesters
union all select 'classes', count(*) from classes
union all select 'subjects', count(*) from subjects
union all select 'class_subjects', count(*) from class_subjects
union all select 'chapters', count(*) from chapters
union all select 'topics', count(*) from topics
union all select 'questions', count(*) from questions
union all select 'chapter_contents', count(*) from chapter_contents
union all select 'midterms', count(*) from midterms
union all select 'midterm_subjects', count(*) from midterm_subjects
union all select 'midterm_chapters', count(*) from midterm_chapters
union all select 'blocked_users', count(*) from blocked_users
union all select 'quiz_assignments', count(*) from quiz_assignments
union all select 'quiz_assignment_topics', count(*) from quiz_assignment_topics
union all select 'question_assets', count(*) from question_assets
union all select 'security_settings', count(*) from security_settings
union all select 'class_enrollment_codes', count(*) from class_enrollment_codes;
```

Source counts at audit time:

```text
profiles=4 attempts=4 attempt_responses=200 semesters=2 classes=3 subjects=4
class_subjects=5 chapters=6 topics=48 questions=2182 chapter_contents=1
midterms=3 midterm_subjects=5 midterm_chapters=6 blocked_users=0
quiz_assignments=0 quiz_assignment_topics=0 question_assets=0
security_settings=1 class_enrollment_codes=1
```

## Gate 5 — RLS and roles

```sql
select tablename, policyname, cmd, qual, with_check
from pg_policies where schemaname = 'public'
order by tablename, policyname;
```

Pass criteria:

- no policies on `profiles` (or only explicit deny-all),
- no anon/authenticated grants on any table,
- the app DB role can read/write the 20 tables and execute the 5 RPCs,
- a direct connection as a browser-like role cannot read `attempts.questions` or `attempt_responses`.

## Gate 6 — Redis behavior

```bash
bun test apps/api/middleware/__tests__/rate-limit.test.ts
```

Manual checks:

- 121 requests in a 60 s window to a 120/min policy return `429` with `RateLimit-*` headers.
- Stopping Redis with fail-open true falls back to memory and logs once.
- Stopping Redis with fail-open false returns `503 RATE_LIMIT_UNAVAILABLE`.
- Keys are under `physics:rl:*` and expire.

## Gate 7 — Storage

```bash
bun test apps/api/tests/cors-and-upload-errors.test.ts
CATALOG_CONTENT_INTEGRATION=1 bun test apps/api/tests/chapter-content.integration.test.ts
```

Pass criteria:

- PDF, image, and ZIP upload succeed within limits,
- signed URL resolves and expires,
- download proxy returns the same bytes,
- replace removes the previous object,
- delete removes the DB row and the object,
- object count/checksums match the source inventory.

## Gate 8 — Application tests

```bash
bun test
bun run typecheck
bunx tsc --noEmit -p apps/web/tsconfig.json
```

Pass criteria:

- all unit/domain/integration tests pass,
- root typecheck passes,
- web typecheck passes.

If a test is skipped, record why. Do not count a skip as a pass.

## Gate 9 — Build and integrity

```bash
bun run build
grep -rnE "drizzle-orm|ioredis|better-auth|@supabase|from ['\"]pg['\"]" \
  packages/domain apps/api/modules/*/application
```

Pass criteria:

- build succeeds for API and web,
- the integrity grep is **empty**,
- no `@supabase` import remains in application/domain,
- `git diff --check` clean.

## Gate 10 — Report

The final report must include:

- commit SHA,
- files changed,
- dependency diff,
- source/target row counts,
- schema diff result,
- auth test result,
- storage checksum result,
- Redis policy,
- all skipped tests and why,
- rollback command,
- any human task still outstanding.

## Rollback

Rollback is a deploy of the previous commit plus the previous env file. It is only valid while the old database is still intact.

- Keep the source database read-only after the dump until the target passes Gate 10.
- Do not drop the old database or bucket during the change window.
- If auth IDs were remapped, rollback requires reversing the mapping before old sessions can work.
- If storage was moved, keep the source objects until the rollback window closes.
