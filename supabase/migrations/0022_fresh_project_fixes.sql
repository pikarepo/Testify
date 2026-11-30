-- ── Fix: quiz_assignments.id default ─────────────────────────────────────────
-- Migration 0013 created quiz_assignments.id as uuid primary key with no
-- DEFAULT. Every other table uses gen_random_uuid(). This sets the default
-- so API insert paths that do not supply an explicit id do not crash.
do $mig$
begin
  if to_regclass('public.quiz_assignments') is null then
    raise notice '0022: public.quiz_assignments missing; skipping id default fix';
    return;
  end if;

  -- Only alter if the column has no default yet.
  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name   = 'quiz_assignments'
      and column_name  = 'id'
      and column_default is not null
  ) then
    execute 'alter table public.quiz_assignments alter column id set default gen_random_uuid()';
    raise notice '0022: set default gen_random_uuid() on quiz_assignments.id';
  else
    raise notice '0022: quiz_assignments.id already has a default; skipping';
  end if;
end
$mig$;

-- ── Fix: notify PostgREST to reload its schema cache ─────────────────────────
-- After running migrations via the SQL editor, PostgREST's internal schema
-- cache does not auto-refresh. Columns added by migrations (class_id,
-- semester_id, question_kind, question_types, etc.) are invisible to
-- PostgREST until it reloads, causing "Could not load the profile." on the
-- first authenticated request. This NOTIFY triggers an immediate cache reload.
notify pgrst, 'reload schema';
