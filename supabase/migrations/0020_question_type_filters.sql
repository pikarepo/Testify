-- Assignment-level question-style filters (conceptual/scenario/application/analytical/direct).
-- Replay-safe and portable in the 0018 style: all DDL lives in a DO block, the
-- table is guarded with to_regclass, and conflicting checks are discovered via
-- pg_constraint instead of assumed by name. Fresh, partial and already-migrated
-- databases therefore converge to the same final state.
do $mig$
declare
  v_names text[];
  v_name text;
begin
  if to_regclass('public.quiz_assignments') is null then
    raise notice '0020: public.quiz_assignments missing; skipping question_types';
    return;
  end if;

  -- Existing rows are backfilled with all five styles, which satisfies the
  -- check added below; ADD COLUMN IF NOT EXISTS makes replays a no-op.
  execute $ddl$
    alter table public.quiz_assignments
      add column if not exists question_types text[] not null
        default '{conceptual,scenario,application,analytical,direct}'
  $ddl$;

  -- Drop only CHECK constraints that mention question_types (this includes
  -- auto-named checks left by a partially applied run). Other columns,
  -- constraints, indexes and objects are never touched.
  select array_agg(conname)
    into v_names
    from pg_constraint
   where conrelid = 'public.quiz_assignments'::regclass
     and contype = 'c'
     and pg_get_constraintdef(oid) like '%question_types%';

  if v_names is not null then
    foreach v_name in array v_names loop
      execute format('alter table public.quiz_assignments drop constraint %I', v_name);
    end loop;
  end if;

  execute $ddl$
    alter table public.quiz_assignments
      add constraint quiz_assignments_question_types_check
        check (
          cardinality(question_types) > 0
          and array_position(question_types, null::text) is null
          and question_types <@ array['conceptual', 'scenario', 'application', 'analytical', 'direct']::text[]
        )
  $ddl$;
end
$mig$;
