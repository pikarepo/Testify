# 03 — Database: Live Schema, Functions, RLS, and Drift

## Sources and method

- Live introspection: `information_schema.columns`, `information_schema.table_constraints`, `pg_policies`, `pg_proc`, `pg_indexes`.
- Migration files: `supabase/migrations/0001_init.sql` through `0029_single_current_midterm.sql`.
- Row counts are from the live database at audit time.
- No data values are reproduced.

## Headline

The **migration ledger and the live schema disagree**. The ledger says all 30 files applied, and a dry run says `0 of 30 pending`, but `public.profiles` is a pre-existing, incompatible table. The cause is `create table if not exists public.profiles` at `0001_init.sql:14`: on a database that already had a starter `profiles` table, every later `alter table` added only the missing catalog columns, never fixed `role`, `email`, or timestamps.

This is invisible to checksum validation because the migration files themselves are unchanged.

## Live tables (20 + 1 view + ledger)

| Table | Rows | Purpose |
|---|---:|---|
| `profiles` | 4 | App users; **schema drift** |
| `attempts` | 4 | Graded attempt headers |
| `attempt_responses` | 200 | Per-question evidence |
| `semesters` | 2 | Academic periods |
| `classes` | 3 | Class sections |
| `subjects` | 4 | Catalog subjects |
| `class_subjects` | 5 | Class ↔ subject |
| `chapters` | 6 | Subject chapters |
| `topics` | 48 | Chapter topics |
| `questions` | 2,182 | MCQ/written questions |
| `chapter_contents` | 1 | Uploaded/linked study content |
| `midterms` | 3 | Exam periods |
| `midterm_subjects` | 5 | Midterm ↔ subject |
| `midterm_chapters` | 6 | Midterm ↔ chapter |
| `blocked_users` | 0 | Blocklist |
| `quiz_assignments` | 0 | Admin quizzes |
| `quiz_assignment_topics` | 0 | Assignment ↔ topic |
| `question_assets` | 0 | Question image/PDF metadata |
| `security_settings` | 1 | Singleton settings |
| `class_enrollment_codes` | 1 | Guest class access |
| `midterm_overview` (view) | — | Live counts; service-role only |
| `schema_migrations` | 30 | Runner ledger |

`app_settings` is dropped by `0014_finish_relational_cleanup.sql` and is absent live.

## Critical schema drift: `profiles`

| Property | Migration intent | Live value |
|---|---|---|
| `role` | `public.user_role` enum, default `'student'` (`0001_init.sql:15-19`) | `text`, default `'user'` |
| `email` | `text not null` | nullable `text` |
| `created_at` | `timestamptz not null default now()` | `timestamp without time zone default now()` |
| `full_name` | `text not null default ''` | `text not null default ''` (matches) |
| `class_id` | `uuid` → `classes`, `SET NULL` | matches |
| `semester_id` | `uuid` → `semesters`, `SET NULL` | matches |
| Extra columns | none | `last_login`, `is_blocked`, `banned_until` |
| Policies | none in repo; deny-by-default | six starter policies (below) |

### Why this is a blocker

1. `handle_new_user()` inserts `(id, email, full_name)` only (`0001_init.sql:73-89`, reasserted at `0016_final_state_reassert.sql:26-46`). With the live default, every new Google signup becomes `role = 'user'`.
2. `apps/api/middleware/auth.ts:57-59` rejects any role that is not `'admin'` or `'student'`.
3. Result: a new Google account can authenticate with Supabase but receives `403` on every API route.
4. The domain type is `Role = 'student' | 'admin'`. The database default is outside the domain contract.
5. A migration that copies `profiles` as-is carries the bug into the new database.

**Required fix before migration:** `alter table public.profiles alter column role set default 'student'`, backfill `'user'` to `'student'`, and add a check constraint or enum for `('student','admin')`.

### Live starter policies on `profiles`

| Policy | Command | Definition |
|---|---|---|
| `No client delete` | DELETE | `false` |
| `No client insert` | INSERT | `false` |
| `No client update` | UPDATE | `false` |
| `Users can insert own profile` | INSERT | `auth.uid() = id` |
| `Users can read own profile` | SELECT | `auth.uid() = id` |
| `Users can view own profile` | SELECT | `auth.uid() = id` |

These policies are **not in any migration file**. The permissive insert policy has no column restriction; if the signup trigger is missing or races, a client could insert its own profile with `role = 'admin'`. The app never uses the anon key for data access, but the anon key is published in the OAuth URL (`auth.controller.ts:42-44`), so this is still a latent privilege-escalation path. Do not copy these policies to the self-hosted database.

## Table definitions

### profiles

`id uuid PK`; `email text`; `full_name text not null default ''`; `role`; `created_at`; `class_id`; `semester_id`; live extras `last_login`, `is_blocked`, `banned_until`.
FKs: `id → auth.users(id) ON DELETE CASCADE` (migration intent; live constraint depends on Supabase auth schema), `class_id → classes` `SET NULL`, `semester_id → semesters` `SET NULL`.

### attempts

`id uuid PK`; `student_id uuid not null`; `status attempt_status not null default 'in_progress'`; `mode text default 'graded'`; `questions jsonb not null`; `question_count`; `correct_count`; `wrong_count`; `unanswered_count`; `score numeric(6,2)`; `percentage numeric(5,2)`; `duration_seconds`; `started_at`; `submitted_at`; `expires_at`; `draft_answers jsonb default '[]'`; `voided_at`; `void_reason`; `extended_seconds`; `subject_id`; `chapter_id`; `midterm_id`; `assignment_id`; `pending_review_count`; `updated_at`.
FKs: `student_id → profiles` CASCADE; `subject_id → subjects` SET NULL; `chapter_id → chapters` SET NULL; `midterm_id → midterms` SET NULL; `assignment_id → quiz_assignments` SET NULL.
Constraints/indexes: `attempts_submitted_has_time`; unique partial `attempts_one_active_per_student_idx` on `(student_id)` where in progress and not voided (`0016:161-166`).

### attempt_responses

`id uuid PK`; `attempt_id`; `student_id`; `question_id text` (not a UUID FK); `category_id text`; `concept`; `difficulty`; `prompt`; `options jsonb`; `selected_option`; `correct_option`; `is_correct`; `time_spent_seconds`; `position`; `submitted_at`; `question_kind`; `answer_text`; `expected_answer`; `grading_status`; `awarded_marks`; `feedback`; `subject_id`; `midterm_id`.
PK: `id`; unique `(attempt_id, question_id)`.
FKs: `attempt_id → attempts` CASCADE; `student_id → profiles` CASCADE; `subject_id → subjects` SET NULL; `midterm_id → midterms` SET NULL.

### Catalog

- `semesters`: `id`, `code unique`, `name`, `starts_on`, `ends_on`, `is_active`, `created_at`.
- `classes`: `id`, `code unique`, `name`, `semester_id → semesters CASCADE`, `is_active`, `created_at`.
- `subjects`: `id`, `slug unique`, `name`, `description`, `is_active`, `created_at`.
- `class_subjects`: `(class_id, subject_id)` PK; both CASCADE.
- `chapters`: `id`, `subject_id → subjects CASCADE`, `title`, `description`, `position`, `weight_percent`, `created_at`.
- `topics`: `id`, `chapter_id → chapters CASCADE`, `title`, `description`, `position`, `weight_percent`, `created_at`.
- `questions`: `id`, `subject_id → subjects CASCADE`, `chapter_id → chapters CASCADE`, `topic_id → topics CASCADE`, `prompt`, `concept`, `difficulty`, `type`, `options jsonb`, `correct_option` nullable for written answers, `position`, `created_at`, `question_kind`, `expected_answer`, `answer_hint`.
- `chapter_contents`: `id`, `chapter_id → chapters CASCADE`, `title`, `kind`, `storage_path`, `url`, `mime_type`, `size_bytes`, `uploaded_by → profiles SET NULL`, `created_at`.

### Midterms

- `midterms`: `id`, `semester_id → semesters CASCADE`, `code`, `name`, `position`, `is_active`, timestamps; unique `(semester_id, code)`.
- `midterm_subjects`: `(midterm_id, subject_id)` PK; both CASCADE.
- `midterm_chapters`: `(midterm_id, chapter_id)` PK; both CASCADE.
- `midterm_overview`: view `security_invoker = true`; service-role only; computes subject/chapter/question/assignment counts.

### Auth-adjacent

- `blocked_users`: `user_id PK → profiles CASCADE`, `reason`, timestamps, `created_by → profiles SET NULL`.
- `security_settings`: singleton `id boolean PK check (id)`, `allowed_email_domains text[]`, six rate-limit fields, `updated_at`, `updated_by → profiles SET NULL`.
- `class_enrollment_codes`: `id`, `class_id → classes CASCADE`, `code unique`, `code_normalized unique`, `label`, `is_active`, `expires_at`, `max_uses`, `use_count`, `created_by → profiles SET NULL`, `created_at`, `last_used_at`.

### Assignments and assets

- `quiz_assignments`: `id`, `title`, `description`, `class_id → classes CASCADE`, `midterm_id → midterms SET NULL`, `student_id → profiles CASCADE`, `subject_id → subjects CASCADE`, `chapter_id → chapters SET NULL`, `question_count 1..100`, `due_at`, `is_active`, timestamps, `created_by → profiles SET NULL`, `question_kinds text[]`, `difficulty_mode`, `question_types text[]`.
- `quiz_assignment_topics`: `(assignment_id, topic_id)` PK; both CASCADE.
- `question_assets`: `question_id PK → questions CASCADE`, image/pdf path/title/mime/size, timestamps.

## User-ID columns that must be preserved

Changing auth providers must preserve these values or update every one:

```text
profiles.id
attempts.student_id
attempt_responses.student_id
chapter_contents.uploaded_by
blocked_users.user_id
blocked_users.created_by
quiz_assignments.student_id
quiz_assignments.created_by
security_settings.updated_by
class_enrollment_codes.created_by
```

`profiles.id` is the root identity. There are 10 direct user-ID columns plus cascade paths through attempts, responses, assignments, blocks, content, and enrollment codes. A new auth user table with different IDs would require a mapping and a multi-table update; preserving the UUID is the lowest-risk path.

## Functions and triggers

| Function | Signature | Security | Purpose |
|---|---|---|---|
| `handle_new_user` | trigger | DEFINER | Insert profile on `auth.users` insert |
| `submit_attempt` | 11 args | DEFINER | Atomic grade + responses |
| `import_catalog_bulk` | `jsonb` | DEFINER | Catalog import wrapper |
| `import_catalog_bulk_base` | `jsonb` | DEFINER | Base importer |
| `catalog_question_counts` | `uuid` | DEFINER | Counts per subject |
| `catalog_question_stats` | `uuid` | DEFINER | Grouped counts |
| `consume_class_enrollment_code` | `uuid` | DEFINER | Atomic code use |
| `normalize_enrollment_code` | `text` | INVOKER | Normalize code |
| `class_enrollment_code_before_write` | trigger | INVOKER | Uppercase + validate code |
| `catalog_text_nfc` | `text` | INVOKER | Unicode normalization |
| `catalog_title_normalized` | `text` | INVOKER | Title normalization |
| `catalog_title_key` | `text` | INVOKER | Title key |
| `catalog_normalize_payload_text` | `jsonb` | INVOKER | Payload normalization |
| `catalog_payload_without_mirror_topics` | `jsonb` | INVOKER | Import helper |

Triggers: `on_auth_user_created on auth.users` (`0001:92-94`, `0017:24-28`), `app_settings_midterms_sync` (obsolete with `app_settings` dropped), `trg_enrollment_code_normalize` (`0028:52-55`).

## RLS reality

- 20 live public tables have `ENABLE ROW LEVEL SECURITY` (21 across the migration history, including the dropped `app_settings`).
- The repo contains **0 `CREATE POLICY` statements**.
- The live database has **6 policies**, all on `profiles`, from a starter schema.
- All application access uses the service-role key, which bypasses RLS.
- Browser roles (`anon`, `authenticated`) are explicitly revoked on sensitive functions/tables; role-existence guards make those statements portable to plain Postgres.
- `midterm_overview` is `security_invoker`, service-role only.
- The migration target does **not** need per-row policies for the current architecture. It needs deny-by-default, no anon/authenticated grants, and a single app DB role. This is a major simplification, but it must be explicit, not accidental.

## Supabase-specific SQL to remove or replace

| Location | Supabase dependency | Replacement |
|---|---|---|
| `0001_init.sql:14-16` | `references auth.users(id)` | Better Auth user table or preserve UUID without FK |
| `0001_init.sql:92-94`, `0016:47-57`, `0017:24-28` | trigger on `auth.users` | Better Auth user hook / app-level profile creation |
| `0004_catalog_and_classes.sql:120-124` | `insert into storage.buckets` | Remove; storage is external |
| `0028_class_enrollment_codes.sql:97` | `notify pgrst, 'reload schema'` | Remove or guard; PostgREST/Supabase-specific |
| `0009`, `0011`, `0013`, `0018` role grants | `anon`, `authenticated`, `service_role` | Guarded by `to_regrole`; keep for compatibility, map to app role |
| `scripts/apply-migrations.ts:112-130` | grants/revokes to Supabase roles | Guarded; add `DATABASE_URL` support |
| `scripts/verify-migrations.ts:38-72` | `SUPABASE_SHIM` | Replace with real Postgres harness for final verification |

## Migration runner state

- 30 SQL files, 6,000 lines.
- Ledger `public.schema_migrations` has all 30 filenames.
- Each file runs in its own transaction with a SHA-256 checksum.
- Advisory lock key `8_427_311`.
- `migrations:apply --dry-run` → `0 of 30 pending`, exit 0, no drift reported.
- Non-standard filename `0015_zz_prepare_active_attempts.sql` sorts after `0015_harden_import_idempotency.sql`; preserve the order.
- `scripts/verify-migrations.ts` runs against PGlite with a fake `auth.users` shim. It proves SQL syntax, not real `pg`/role/`SECURITY DEFINER` behavior.

## Data migration constraints

- `attempts.questions` is a JSON snapshot with correct answers. Do not expose it to clients during migration.
- `attempt_responses.question_id` is text, not UUID; preserve it even if catalog IDs change.
- `chapter_contents.storage_path` and `question_assets.*_path` are storage object keys; moving storage requires copying bytes and preserving exact paths or rewriting these columns.
- `midterm_overview` depends on `midterms`, `midterm_subjects`, `midterm_chapters`, `questions`, `quiz_assignments`; recreate it after all tables exist.
- Deleting a profile cascades attempts/responses; do not use profile deletion as an auth cleanup shortcut.
