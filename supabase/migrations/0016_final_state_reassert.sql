-- Final-state reassertion for migrations that can be replayed out of order.
--
-- 0001_init.sql replay after 0002 restores an older submit_attempt body that
-- allows voided attempts to be submitted and does not clear drafts. 0003 can
-- resurrect app_settings after 0014 dropped it. The profile trigger fix was
-- historically shipped as a duplicate 0004 file; it is re-applied here so a
-- fresh database gets it regardless of file ordering.
--
-- The bulk importer is NOT redefined here: 0015_harden_import_idempotency.sql
-- owns the final public.import_catalog_bulk(jsonb) definition.
--
-- Every block is guarded with to_regclass / to_regprocedure so this migration
-- is safe on partial, fully migrated, and already-hardened databases.

-- ── Profile trigger / full_name fix ──────────────────────────────────────────
do $mig$
begin
  if to_regclass('public.profiles') is null then
    raise notice '0016: public.profiles missing; skipping profile trigger fix';
    return;
  end if;

  execute $ddl$
    alter table public.profiles
      add column if not exists full_name text not null default '';

    create or replace function public.handle_new_user()
    returns trigger
    language plpgsql
    security definer
    set search_path = public
    as $fn$
    begin
      insert into public.profiles (id, email, full_name)
      values (
        new.id,
        coalesce(new.email, ''),
        coalesce(new.raw_user_meta_data ->> 'full_name', '')
      )
      on conflict (id) do nothing;
      return new;
    end;
    $fn$;
  $ddl$;

  -- auth.users is managed by Supabase; only touch the trigger when present.
  if to_regclass('auth.users') is not null then
    execute $ddl$
      drop trigger if exists on_auth_user_created on auth.users;
      create trigger on_auth_user_created
        after insert on auth.users
        for each row execute function public.handle_new_user();
    $ddl$;
  end if;
end
$mig$;

-- ── FINAL submit_attempt (from 0002_exam_controls.sql) ───────────────────────
-- Re-assert after any replay of 0001. The updated statement rejects voided
-- attempts, clears draft_answers, and writes responses transactionally.
do $mig$
begin
  if to_regclass('public.attempts') is null
     or to_regclass('public.attempt_responses') is null then
    raise notice '0016: attempt tables missing; keeping existing submit_attempt';
    return;
  end if;

  -- 0002's body depends on voided_at and draft_answers; do not replace the
  -- function if an older database has not been upgraded yet.
  if (select count(*)
        from information_schema.columns
       where table_schema = 'public'
         and table_name = 'attempts'
         and column_name in ('voided_at', 'draft_answers')) < 2 then
    raise notice '0016: attempt control columns missing; keeping existing submit_attempt';
    return;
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
    p_responses jsonb
  ) returns void
  language plpgsql
  security definer
  set search_path = public
  as $fn$
  declare
    v_updated integer;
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
           draft_answers = '[]'::jsonb
     where id = p_attempt_id
       and student_id = p_student_id
       and status = 'in_progress'
       and voided_at is null;

    get diagnostics v_updated = row_count;
    if v_updated = 0 then
      raise exception 'ATTEMPT_NOT_SUBMITTABLE' using errcode = 'P0001';
    end if;

    insert into public.attempt_responses (
      attempt_id, student_id, question_id, category_id, concept, difficulty,
      prompt, options, selected_option, correct_option, is_correct,
      time_spent_seconds, position, submitted_at
    )
    select
      p_attempt_id, p_student_id, r.question_id, r.category_id, r.concept, r.difficulty,
      r.prompt, r.options, r.selected_option, r.correct_option, r.is_correct,
      coalesce(r.time_spent_seconds, 0), r.position, p_submitted_at
    from jsonb_to_recordset(p_responses) as r(
      question_id text, category_id text, concept text, difficulty text, prompt text,
      options jsonb, selected_option integer, correct_option integer, is_correct boolean,
      time_spent_seconds integer, position integer
    )
    on conflict (attempt_id, question_id) do nothing;
  end;
  $fn$;
  $ddl$;
end
$mig$;

-- ── One live attempt per student ────────────────────────────────────────────
-- status is public.attempt_status ('in_progress' | 'submitted'); the literal
-- is coerced to the enum type in the partial predicate. voided_at was added
-- in 0002. The service maps the resulting 23505 to ConflictError.
do $mig$
begin
  if to_regclass('public.attempts') is null then
    raise notice '0016: public.attempts missing; skipping active-attempt index';
    return;
  end if;

  if (select count(*)
        from information_schema.columns
       where table_schema = 'public'
         and table_name = 'attempts'
         and column_name in ('student_id', 'status', 'voided_at')) < 3 then
    raise notice '0016: attempt columns missing; skipping active-attempt index';
    return;
  end if;

  create unique index if not exists attempts_one_active_per_student_idx
    on public.attempts (student_id)
   where status = 'in_progress' and voided_at is null;
end
$mig$;

-- ── Canonical relational midterm_overview (from 0013) ────────────────────────
-- A replay of 0011/0012 can reinstall a compatibility view whose
-- assignment_count parses app_settings JSON. Reassert the relational
-- definition last; this also removes any view dependency on app_settings
-- before the cleanup block below drops that table.
do $mig$
begin
  if to_regclass('public.midterms') is null
     or to_regclass('public.semesters') is null
     or to_regclass('public.midterm_subjects') is null
     or to_regclass('public.midterm_chapters') is null
     or to_regclass('public.chapters') is null
     or to_regclass('public.questions') is null
     or to_regclass('public.quiz_assignments') is null then
    raise notice '0016: relational midterm overview dependencies missing; keeping existing view';
    return;
  end if;

  execute $ddl$
    -- CREATE OR REPLACE cannot drop the legacy subject_ids/chapter_ids columns,
    -- so drop the view before recreating the canonical column set.
    drop view if exists public.midterm_overview;

    create or replace view public.midterm_overview with (security_invoker = true) as
    select
      m.id,
      m.semester_id,
      s.name as semester_name,
      m.code,
      m.name,
      m.position,
      m.is_active,
      (select count(*)::bigint from public.midterm_subjects where midterm_id = m.id) as subject_count,
      (select count(*)::bigint from public.midterm_chapters where midterm_id = m.id) as chapter_count,
      (
        select count(*)::bigint
        from public.chapters c
        where exists (
          select 1 from public.midterm_chapters mc
          where mc.midterm_id = m.id and mc.chapter_id = c.id
        )
      ) as existing_chapter_count,
      (
        select count(*)::bigint
        from public.questions q
        where exists (
          select 1 from public.midterm_subjects ms where ms.midterm_id = m.id and ms.subject_id = q.subject_id
        )
          and exists (
          select 1 from public.midterm_chapters mc where mc.midterm_id = m.id and mc.chapter_id = q.chapter_id
        )
      ) as question_count,
      (
        select count(*)::bigint
        from public.quiz_assignments a
        where a.midterm_id = m.id
      ) as assignment_count,
      m.created_at,
      m.updated_at
    from public.midterms m
    left join public.semesters s on s.id = m.semester_id;

    revoke all on public.midterm_overview from public, anon, authenticated;
    grant select on public.midterm_overview to service_role;
  $ddl$;
end
$mig$;

-- ── Keep app_settings removed only when all replacements exist ──────────────
do $mig$
begin
  if to_regclass('public.app_settings') is null then
    return;
  end if;

  if to_regclass('public.midterms') is not null
     and to_regclass('public.blocked_users') is not null
     and to_regclass('public.quiz_assignments') is not null
     and to_regclass('public.question_assets') is not null
     and to_regclass('public.security_settings') is not null then
    drop table if exists public.app_settings;
  else
    raise notice
      '0016: app_settings retained because one or more relational replacements are missing';
  end if;
end
$mig$;

-- ── Revoke PUBLIC/anon/authenticated EXECUTE on SECURITY DEFINER RPCs ────────
-- PostgreSQL grants EXECUTE to PUBLIC by default. Revoking only from anon /
-- authenticated (0002) or only from PUBLIC (0006) leaves the role able to
-- reach these functions through the other grant. Revoke from all three and
-- leave service_role as the only executor.
--
-- Signature sources:
--   submit_attempt         0002_exam_controls.sql (10 args, uuid/uuid/timestamptz/
--                          integer x3 / numeric x2 / integer / jsonb)
--   catalog_question_counts 0006_catalog_question_counts.sql (uuid)
--   catalog_question_stats  0006_catalog_question_counts.sql (uuid)
do $mig$
begin
  if to_regprocedure(
    'public.submit_attempt(uuid, uuid, timestamptz, integer, integer, integer, numeric, numeric, integer, jsonb)'
  ) is not null then
    execute $ddl$
      revoke all on function public.submit_attempt(
        uuid, uuid, timestamptz, integer, integer, integer, numeric, numeric, integer, jsonb
      ) from public, anon, authenticated;
      grant execute on function public.submit_attempt(
        uuid, uuid, timestamptz, integer, integer, integer, numeric, numeric, integer, jsonb
      ) to service_role;
    $ddl$;
  end if;

  if to_regprocedure('public.catalog_question_counts(uuid)') is not null then
    execute $ddl$
      revoke all on function public.catalog_question_counts(uuid)
        from public, anon, authenticated;
      grant execute on function public.catalog_question_counts(uuid)
        to service_role;
    $ddl$;
  end if;

  if to_regprocedure('public.catalog_question_stats(uuid)') is not null then
    execute $ddl$
      revoke all on function public.catalog_question_stats(uuid)
        from public, anon, authenticated;
      grant execute on function public.catalog_question_stats(uuid)
        to service_role;
    $ddl$;
  end if;
end
$mig$;
