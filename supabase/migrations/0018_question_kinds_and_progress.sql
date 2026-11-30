-- Question kinds (MCQ + written answers), manual grading, assignment question
-- mix/difficulty and per-student subject/midterm progress.
--
-- Replay-safe style follows 0015/0016: object references are guarded with
-- to_regclass / to_regprocedure / information_schema, columns are added with
-- ADD COLUMN IF NOT EXISTS, and replaced constraints/functions/views are
-- dropped or re-created by stable name inside DO blocks. Keeping all DDL in
-- DO blocks makes a partially migrated database a no-op instead of a failure.

-- ── 0. Session-local portability helper ─────────────────────────────────────
-- Supabase roles exist on every Supabase project but not on plain Postgres.
-- This helper applies revoke/grant statements only for roles that actually
-- exist, so the same file is safe on any deployment. It lives in pg_temp and
-- is dropped at the end of this migration.
create or replace function pg_temp._0018_apply_grants(
  p_revoke_sql text,
  p_grant_sql text
) returns void language plpgsql as $fn$
declare
  v_roles text[] := array['public'];
begin
  if to_regrole('anon') is not null then
    v_roles := array_append(v_roles, 'anon');
  end if;
  if to_regrole('authenticated') is not null then
    v_roles := array_append(v_roles, 'authenticated');
  end if;
  if p_revoke_sql is not null then
    execute format(p_revoke_sql, array_to_string(v_roles, ', '));
  end if;
  if p_grant_sql is not null and to_regrole('service_role') is not null then
    execute p_grant_sql;
  end if;
end
$fn$;

-- ── 1. public.questions ─────────────────────────────────────────────────────
-- question_kind is the answer format; the existing `type` column remains the
-- question style (conceptual/scenario/application/analytical) and is untouched.
do $mig$
declare
  v_names text[];
  v_name text;
begin
  if to_regclass('public.questions') is null then
    raise notice '0018: public.questions missing; skipping catalog changes';
    return;
  end if;

  execute $ddl$
    alter table public.questions
      add column if not exists question_kind text not null default 'mcq'
        check (question_kind in ('mcq', 'short_answer', 'long_answer')),
      add column if not exists expected_answer text,
      add column if not exists answer_hint text
  $ddl$;

  -- Old migrations created the correct_option check with an auto-generated
  -- name. Drop every check that mentions a column we are redefining, then add
  -- canonical named checks; this works whether or not this file was run before.
  select array_agg(conname)
    into v_names
    from pg_constraint
   where conrelid = 'public.questions'::regclass
     and contype = 'c'
     and (pg_get_constraintdef(oid) like '%correct_option%'
       or pg_get_constraintdef(oid) like '%question_kind%');

  if v_names is not null then
    foreach v_name in array v_names loop
      execute format('alter table public.questions drop constraint %I', v_name);
    end loop;
  end if;

  execute $ddl$
    alter table public.questions alter column correct_option drop not null;

    alter table public.questions
      add constraint questions_question_kind_check
        check (question_kind in ('mcq', 'short_answer', 'long_answer')),
      -- Written answers have no option index; MCQs still require four options.
      add constraint questions_correct_option_check
        check (correct_option is null or correct_option between 0 and 3),
      -- Grandfathered as NOT VALID: older deployments may have imported rows
      -- with an empty options array. New/updated rows still enforce the shape.
      add constraint questions_mcq_shape_check
        check (
          case
            when question_kind <> 'mcq' then true
            when jsonb_typeof(options) <> 'array' then true
            -- Empty options are the transitional state written by the legacy
            -- importer before the wrapper applies the real question_kind.
            else jsonb_array_length(options) in (0, 4) and correct_option is not null
          end
        ) not valid
  $ddl$;
end
$mig$;

-- ── 2. public.attempt_responses ─────────────────────────────────────────────
-- Per-response grading metadata, subject/midterm attribution and indexes used
-- by the progress view and the review queue.
do $mig$
declare
  v_names text[];
  v_name text;
begin
  if to_regclass('public.attempt_responses') is null then
    raise notice '0018: public.attempt_responses missing; skipping response changes';
    return;
  end if;

  execute $ddl$
    alter table public.attempt_responses
      add column if not exists question_kind text not null default 'mcq'
        check (question_kind in ('mcq', 'short_answer', 'long_answer')),
      add column if not exists answer_text text,
      add column if not exists expected_answer text,
      add column if not exists grading_status text not null default 'graded'
        check (grading_status in ('graded', 'pending_review')),
      add column if not exists awarded_marks numeric(6, 2),
      add column if not exists feedback text,
      add column if not exists subject_id uuid,
      add column if not exists midterm_id uuid
  $ddl$;

  -- Reassert the references even if a partial database created plain uuid
  -- columns before the referenced tables were present (ON DELETE SET NULL so
  -- deleting catalog data never destroys answer evidence).
  if to_regclass('public.subjects') is not null
     and not exists (
       select 1
         from pg_constraint
        where conrelid = 'public.attempt_responses'::regclass
          and contype = 'f'
          and pg_get_constraintdef(oid) like '%subject_id%'
     ) then
    execute $ddl$
      alter table public.attempt_responses
        add constraint attempt_responses_subject_id_fkey
        foreign key (subject_id) references public.subjects(id) on delete set null
    $ddl$;
  end if;

  if to_regclass('public.midterms') is not null
     and not exists (
       select 1
         from pg_constraint
        where conrelid = 'public.attempt_responses'::regclass
          and contype = 'f'
          and pg_get_constraintdef(oid) like '%midterm_id%'
     ) then
    execute $ddl$
      alter table public.attempt_responses
        add constraint attempt_responses_midterm_id_fkey
        foreign key (midterm_id) references public.midterms(id) on delete set null
    $ddl$;
  end if;

  -- Same check replacement as questions: nullable correct_option, but still
  -- constrained to 0..3 when present.
  select array_agg(conname)
    into v_names
    from pg_constraint
   where conrelid = 'public.attempt_responses'::regclass
     and contype = 'c'
     and (pg_get_constraintdef(oid) like '%correct_option%'
       or pg_get_constraintdef(oid) like '%question_kind%'
       or pg_get_constraintdef(oid) like '%grading_status%');

  if v_names is not null then
    foreach v_name in array v_names loop
      execute format('alter table public.attempt_responses drop constraint %I', v_name);
    end loop;
  end if;

  execute $ddl$
    alter table public.attempt_responses alter column correct_option drop not null;

    alter table public.attempt_responses
      add constraint attempt_responses_question_kind_check
        check (question_kind in ('mcq', 'short_answer', 'long_answer')),
      add constraint attempt_responses_grading_status_check
        check (grading_status in ('graded', 'pending_review')),
      add constraint attempt_responses_correct_option_check
        check (correct_option is null or correct_option between 0 and 3)
  $ddl$;

  -- Index cleanup and the indexes actually used by the API are applied in
  -- section 7 so fresh and already-migrated databases converge.
end
$mig$;

-- ── 3. public.quiz_assignments ──────────────────────────────────────────────
-- Assignment-level question kinds and difficulty selection.
do $mig$
declare
  v_names text[];
  v_name text;
begin
  if to_regclass('public.quiz_assignments') is null then
    raise notice '0018: public.quiz_assignments missing; skipping assignment changes';
    return;
  end if;

  execute $ddl$
    alter table public.quiz_assignments
      add column if not exists question_kinds text[] not null default '{mcq}',
      add column if not exists difficulty_mode text not null default 'mixed'
  $ddl$;

  select array_agg(conname)
    into v_names
    from pg_constraint
   where conrelid = 'public.quiz_assignments'::regclass
     and contype = 'c'
     and (pg_get_constraintdef(oid) like '%question_kinds%'
       or pg_get_constraintdef(oid) like '%difficulty_mode%');

  if v_names is not null then
    foreach v_name in array v_names loop
      execute format('alter table public.quiz_assignments drop constraint %I', v_name);
    end loop;
  end if;

  execute $ddl$
    alter table public.quiz_assignments
      add constraint quiz_assignments_question_kinds_check
        check (
          cardinality(question_kinds) > 0
          and array_position(question_kinds, null::text) is null
          and question_kinds <@ array['mcq', 'short_answer', 'long_answer']::text[]
        ),
      add constraint quiz_assignments_difficulty_mode_check
        check (difficulty_mode in ('easy', 'moderate', 'difficult', 'mixed'))
  $ddl$;
end
$mig$;

-- ── 4. public.attempts ──────────────────────────────────────────────────────
-- Attempt-level midterm/assignment attribution and the pending review counter.
do $mig$
begin
  if to_regclass('public.attempts') is null then
    raise notice '0018: public.attempts missing; skipping attempt changes';
    return;
  end if;

  execute $ddl$
    alter table public.attempts
      add column if not exists midterm_id uuid,
      add column if not exists assignment_id uuid,
      add column if not exists pending_review_count integer not null default 0,
      -- The repository uses this for optimistic revision checks; earlier
      -- migrations never created it.
      add column if not exists updated_at timestamptz not null default now()
  $ddl$;

  if to_regclass('public.midterms') is not null
     and not exists (
       select 1
         from pg_constraint
        where conrelid = 'public.attempts'::regclass
          and contype = 'f'
          and pg_get_constraintdef(oid) like '%midterm_id%'
     ) then
    execute $ddl$
      alter table public.attempts
        add constraint attempts_midterm_id_fkey
        foreign key (midterm_id) references public.midterms(id) on delete set null
    $ddl$;
  end if;

  if to_regclass('public.quiz_assignments') is not null
     and not exists (
       select 1
         from pg_constraint
        where conrelid = 'public.attempts'::regclass
          and contype = 'f'
          and pg_get_constraintdef(oid) like '%assignment_id%'
     ) then
    execute $ddl$
      alter table public.attempts
        add constraint attempts_assignment_id_fkey
        foreign key (assignment_id) references public.quiz_assignments(id) on delete set null
    $ddl$;
  end if;

end
$mig$;

-- ── 5. public.submit_attempt ────────────────────────────────────────────────
-- Drop the exact 10-argument legacy signature first so the new function (with
-- a defaulted 11th argument) is the only callable form; passing 10 arguments
-- keeps working. Older payloads without the new keys fall back to mcq/graded.
do $mig$
begin
  if to_regclass('public.attempts') is null
     or to_regclass('public.attempt_responses') is null then
    raise notice '0018: attempt tables missing; keeping existing submit_attempt';
    return;
  end if;

  -- The final 0016 body depends on voided_at / draft_answers; the new response
  -- insert depends on the columns added above.
  if (select count(*)
        from information_schema.columns
       where table_schema = 'public'
         and table_name = 'attempts'
         and column_name in ('voided_at', 'draft_answers', 'pending_review_count')) < 3
     or (select count(*)
        from information_schema.columns
       where table_schema = 'public'
         and table_name = 'attempt_responses'
         and column_name in ('question_kind', 'grading_status', 'subject_id', 'midterm_id')) < 4 then
    raise notice '0018: new attempt columns missing; keeping existing submit_attempt';
    return;
  end if;

  -- Drop by exact signature (not just CREATE OR REPLACE) to avoid two overloads
  -- competing for the historical 10-argument call.
  if to_regprocedure(
    'public.submit_attempt(uuid, uuid, timestamptz, integer, integer, integer, numeric, numeric, integer, jsonb)'
  ) is not null then
    execute $ddl$
      drop function if exists public.submit_attempt(
        uuid, uuid, timestamptz, integer, integer, integer, numeric, numeric, integer, jsonb
      )
    $ddl$;
  end if;

  execute $ddl$
  create or replace function public.submit_attempt(
    p_attempt_id uuid,
    p_student_id uuid,
    p_submitted_at timestamptz,
    p_correct integer,
    p_wrong integer,
    p_unanswered integer,
    p_score numeric,
    p_percentage numeric,
    p_duration integer,
    p_responses jsonb,
    p_pending_review integer default 0
  ) returns void
  language plpgsql
  security definer
  set search_path = public
  as $fn$
  declare
    v_updated integer;
    v_uuid_pattern constant text :=
      '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
  begin
    update public.attempts
       set status = 'submitted',
           correct_count = p_correct,
           wrong_count = p_wrong,
           unanswered_count = p_unanswered,
           score = p_score,
           percentage = p_percentage,
           duration_seconds = p_duration,
           submitted_at = p_submitted_at,
           draft_answers = '[]'::jsonb,
           pending_review_count = coalesce(p_pending_review, 0)
     where id = p_attempt_id
       and student_id = p_student_id
       and status = 'in_progress'
       and voided_at is null;

    get diagnostics v_updated = row_count;
    if v_updated = 0 then
      raise exception 'ATTEMPT_NOT_SUBMITTABLE' using errcode = 'P0001';
    end if;

    -- subject_id / midterm_id are validated before the uuid cast so a stale or
    -- malformed id in a payload cannot fail the whole submission via the FK.
    insert into public.attempt_responses (
      attempt_id, student_id, question_id, category_id, concept, difficulty,
      prompt, options, selected_option, correct_option, is_correct,
      time_spent_seconds, position, submitted_at,
      question_kind, answer_text, expected_answer, grading_status, awarded_marks, feedback,
      subject_id, midterm_id
    )
    select
      p_attempt_id, p_student_id, r.question_id, r.category_id, r.concept, r.difficulty,
      r.prompt, r.options, r.selected_option, nullif(r.correct_option, -1), r.is_correct,
      coalesce(r.time_spent_seconds, 0), r.position, p_submitted_at,
      coalesce(nullif(r.question_kind, ''), 'mcq'),
      r.answer_text,
      r.expected_answer,
      coalesce(nullif(r.grading_status, ''), 'graded'),
      r.awarded_marks,
      r.feedback,
      case
        when r.subject_id ~ v_uuid_pattern
         and exists (select 1 from public.subjects s where s.id = r.subject_id::uuid)
        then r.subject_id::uuid
      end,
      case
        when r.midterm_id ~ v_uuid_pattern
         and exists (select 1 from public.midterms m where m.id = r.midterm_id::uuid)
        then r.midterm_id::uuid
      end
    from jsonb_to_recordset(p_responses) as r(
      question_id text, category_id text, concept text, difficulty text, prompt text,
      options jsonb, selected_option integer, correct_option integer, is_correct boolean,
      time_spent_seconds integer, position integer,
      question_kind text, answer_text text, expected_answer text, grading_status text, awarded_marks numeric,
      feedback text, subject_id text, midterm_id text
    )
    on conflict (attempt_id, question_id) do nothing;
  end;
  $fn$;
  $ddl$;

  -- PostgreSQL grants EXECUTE to PUBLIC by default: revoke from the
  -- browser-facing roles that exist (multi-deployment safe), leave service_role
  -- as the only executor.
  perform pg_temp._0018_apply_grants(
    'revoke all on function public.submit_attempt(uuid, uuid, timestamptz, integer, integer, integer, numeric, numeric, integer, jsonb, integer) from %s',
    'grant execute on function public.submit_attempt(uuid, uuid, timestamptz, integer, integer, integer, numeric, numeric, integer, jsonb, integer) to service_role'
  );
end
$mig$;

-- ── 6. public.catalog_question_stats(uuid) ──────────────────────────────────
-- Return type changes (question_kind is added), so DROP before CREATE. The
-- grouped question_kind index also serves the catalog kind filter app-wide.
do $mig$
begin
  if to_regclass('public.questions') is null then
    raise notice '0018: public.questions missing; skipping catalog stats';
    return;
  end if;

  if (select count(*)
        from information_schema.columns
       where table_schema = 'public'
         and table_name = 'questions'
         and column_name = 'question_kind') = 1 then
    execute $ddl$
      create index if not exists idx_questions_question_kind
        on public.questions (question_kind)
    $ddl$;
  end if;

  if to_regprocedure('public.catalog_question_stats(uuid)') is not null then
    execute $ddl$ drop function if exists public.catalog_question_stats(uuid) $ddl$;
  end if;

  execute $ddl$
  create or replace function public.catalog_question_stats(p_subject_id uuid)
  returns table (
    topic_id uuid,
    difficulty text,
    type text,
    question_kind text,
    question_count bigint
  )
  language sql
  stable
  security definer
  set search_path = public
  as $fn$
    select q.topic_id, q.difficulty, q.type, q.question_kind, count(*)::bigint as question_count
      from public.questions q
     where q.subject_id = p_subject_id
     group by q.topic_id, q.difficulty, q.type, q.question_kind;
  $fn$;
  $ddl$;

  perform pg_temp._0018_apply_grants(
    'revoke all on function public.catalog_question_stats(uuid) from %s',
    'grant execute on function public.catalog_question_stats(uuid) to service_role'
  );
end
$mig$;

-- ── 7. Index cleanup + performance indexes ──────────────────────────────────
-- Progress is computed in the application layer, so the unused aggregate view
-- and the indexes added for it are removed. The indexes below match the actual
-- filters/ordering in the repository queries. Everything is guarded so fresh
-- and already-migrated databases converge.
do $mig$
begin
  -- Objects added by an earlier run of 0018 that the application never uses.
  drop view if exists public.student_subject_progress cascade;
  drop index if exists public.attempt_responses_student_midterm_idx;
  drop index if exists public.attempt_responses_attempt_grading_idx;
  drop index if exists public.attempt_responses_question_kind_idx;
  drop index if exists public.attempts_student_midterm_submitted_idx;

  -- Pre-existing indexes from earlier migrations are intentionally left alone:
  -- the cleanup contract only removes deprecated objects added by an earlier
  -- run of this migration. Redundant indexes are harmless and may still serve
  -- read paths we have not fully inventoried.

  if to_regclass('public.attempts') is not null then
    if (select count(*)
          from information_schema.columns
         where table_schema = 'public'
           and table_name = 'attempts'
           and column_name in ('student_id', 'status', 'voided_at', 'submitted_at')) = 4 then
      execute $ddl$
        create index if not exists attempts_student_status_voided_submitted_idx
          on public.attempts (student_id, status, voided_at, submitted_at desc)
      $ddl$;
    end if;
    if (select count(*)
          from information_schema.columns
         where table_schema = 'public'
           and table_name = 'attempts'
           and column_name in ('student_id', 'started_at')) = 2 then
      execute $ddl$
        create index if not exists attempts_student_started_idx
          on public.attempts (student_id, started_at desc)
      $ddl$;
    end if;
  end if;

  if to_regclass('public.questions') is not null then
    if (select count(*)
          from information_schema.columns
         where table_schema = 'public'
           and table_name = 'questions'
           and column_name in ('subject_id', 'topic_id', 'question_kind', 'difficulty', 'type', 'position')) = 6 then
      execute $ddl$
        create index if not exists questions_scope_kind_difficulty_idx
          on public.questions (subject_id, topic_id, question_kind, difficulty, type, position, id)
      $ddl$;
    end if;
  end if;

  if to_regclass('public.profiles') is not null
     and exists (
       select 1
         from information_schema.columns
        where table_schema = 'public'
          and table_name = 'profiles'
          and column_name = 'email'
     ) then
    execute $ddl$
      create index if not exists profiles_email_exact_idx
        on public.profiles (email)
    $ddl$;
  end if;

  if to_regclass('public.quiz_assignments') is not null then
    if (select count(*)
          from information_schema.columns
         where table_schema = 'public'
           and table_name = 'quiz_assignments'
           and column_name in ('midterm_id', 'is_active', 'class_id')) = 3 then
      execute $ddl$
        create index if not exists quiz_assignments_midterm_active_class_idx
          on public.quiz_assignments (midterm_id, is_active, class_id)
      $ddl$;
    end if;
  end if;
end
$mig$;

-- ── 8. Transactional bulk import (question kinds written in the same call) ──
-- The 0015 importer creates questions with the legacy columns only. Rename it
-- to a base function and wrap it so question_kind / expected_answer /
-- answer_hint are applied inside the SAME function call (one transaction).
-- The API's post-import patch stays as a fallback for pre-0018 databases.
do $mig$
begin
  if to_regclass('public.questions') is null
     or to_regprocedure('public.import_catalog_bulk(jsonb)') is null then
    raise notice '0018: catalog importer missing; skipping transactional wrapper';
    return;
  end if;

  -- Rename exactly once. 0012 already renamed an older importer to
  -- import_catalog_bulk_legacy; we use a distinct name so replays converge.
  if to_regprocedure('public.import_catalog_bulk_base(jsonb)') is null then
    execute $ddl$
      alter function public.import_catalog_bulk(jsonb) rename to import_catalog_bulk_base
    $ddl$;
  end if;

  execute $ddl$
  create or replace function public.import_catalog_bulk(payload jsonb)
  returns jsonb
  language plpgsql
  security definer
  set search_path = public
  as $fn$
  declare
    v_result jsonb;
    v_subject_id uuid;
    v_uuid_pattern constant text :=
      '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
  begin
    if payload is null or jsonb_typeof(payload) <> 'object' then
      raise exception 'Payload must be a JSON object';
    end if;

    -- All legacy + midterm work happens inside the base function; this wrapper
    -- runs in the same statement, so a failure rolls the entire import back.
    v_result := public.import_catalog_bulk_base(payload);
    v_subject_id := nullif(v_result->>'subjectId', '')::uuid;

    if v_subject_id is not null then
      -- Mirror the base importer's topic resolution so we update exactly the
      -- same rows it upserted (natural key: topic_id + md5(trimmed prompt)).
      update public.questions q
         set question_kind = coalesce(nullif(x.kind, ''), 'mcq'),
             expected_answer = nullif(x.entry->>'expectedAnswer', ''),
             answer_hint = nullif(x.entry->>'answerHint', '')
        from (
          with chapters as (
            select c.elem,
                   btrim(coalesce(c.elem->>'title', '')) as title,
                   case when c.elem->>'id' ~ v_uuid_pattern
                        then (c.elem->>'id')::uuid end as explicit_id,
                   c.ord
              from jsonb_array_elements(
                     coalesce(payload->'chapters', '[]'::jsonb)
                   ) with ordinality as c(elem, ord)
          ), chapters_dedup as (
            select distinct on (lower(title)) *
              from chapters
             order by lower(title),
                      case when explicit_id is null then 1 else 0 end, ord
          ), chapter_map as (
            select d.*,
                   coalesce(
                     d.explicit_id,
                     (select c2.id
                        from public.chapters c2
                       where c2.subject_id = v_subject_id
                         and lower(btrim(c2.title)) = lower(d.title)
                       limit 1)
                   ) as chapter_id
              from chapters_dedup d
          ), topics_raw as (
            select m.chapter_id,
                   btrim(coalesce(t.elem->>'title', '')) as title,
                   case when t.elem->>'id' ~ v_uuid_pattern
                        then (t.elem->>'id')::uuid end as explicit_id,
                   t.elem,
                   t.ord
              from chapter_map m
              cross join lateral jsonb_array_elements(
                coalesce(m.elem->'topics', '[]'::jsonb)
              ) with ordinality as t(elem, ord)
          ), topics_dedup as (
            select distinct on (chapter_id, lower(title)) *
              from topics_raw
             order by chapter_id, lower(title),
                      case when explicit_id is null then 1 else 0 end, ord
          ), topics_resolved as (
            select d.*,
                   (
                     select t2.id
                       from public.topics t2
                      where t2.chapter_id = d.chapter_id
                        and (t2.id = d.explicit_id
                             or lower(btrim(t2.title)) = lower(d.title))
                      order by case when t2.id = d.explicit_id then 0 else 1 end
                      limit 1
                   ) as topic_id
              from topics_dedup d
          ), question_entries as (
            select tr.topic_id,
                   btrim(coalesce(q.elem->>'prompt', '')) as prompt,
                   coalesce(q.elem->>'questionKind', 'mcq') as kind,
                   q.elem as entry,
                   q.ord
              from topics_resolved tr
              cross join lateral jsonb_array_elements(
                coalesce(tr.elem->'questions', '[]'::jsonb)
              ) with ordinality as q(elem, ord)
             where tr.topic_id is not null
          )
          select distinct on (topic_id, md5(prompt))
                 topic_id, prompt, kind, entry, ord
            from question_entries
           order by topic_id, md5(prompt), ord
        ) as x
       where q.topic_id = x.topic_id
         and md5(q.prompt) = md5(x.prompt)
         and q.question_kind is distinct from coalesce(nullif(x.kind, ''), 'mcq');
    end if;

    return v_result;
  end;
  $fn$;
  $ddl$;

  perform pg_temp._0018_apply_grants(
    'revoke all on function public.import_catalog_bulk(jsonb) from %s',
    'grant execute on function public.import_catalog_bulk(jsonb) to service_role'
  );
end
$mig$;

-- ── 9. Cleanup ──────────────────────────────────────────────────────────────
-- The session-local grant helper is no longer needed.
drop function if exists pg_temp._0018_apply_grants(text, text);
