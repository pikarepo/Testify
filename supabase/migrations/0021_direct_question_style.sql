-- Fifth question style `direct` plus the legacy `diect` typo repair.
-- Portable/replay-safe in the 0018/0020 style: every object is guarded with
-- to_regclass / information_schema, checks are found via pg_constraint, and all
-- DDL runs inside DO blocks. Only question_types CHECK constraints are replaced.
do $mig$
declare
  -- The API's alias map is direct: ['direct', 'diect']; the extra entries are
  -- exact case variants of the typo, never broad trim/lower/LIKE rewrites.
  v_aliases text[] := array['diect', 'Diect', 'DIECT'];
begin
  if to_regclass('public.questions') is null then
    raise notice '0021: public.questions missing; skipping type normalization';
    return;
  end if;

  if not exists (
    select 1
      from information_schema.columns
     where table_schema = 'public'
       and table_name = 'questions'
       and column_name = 'type'
  ) then
    raise notice '0021: public.questions.type missing; skipping type normalization';
    return;
  end if;

  -- Exact alias matches only: unrelated styles are never rewritten.
  update public.questions q
     set type = 'direct'
   where q.type = any(v_aliases);
end
$mig$;

do $mig$
declare
  v_names text[];
  v_name text;
  v_aliases text[] := array['diect', 'Diect', 'DIECT'];
begin
  if to_regclass('public.quiz_assignments') is null then
    raise notice '0021: public.quiz_assignments missing; skipping style normalization';
    return;
  end if;

  if not exists (
    select 1
      from information_schema.columns
     where table_schema = 'public'
       and table_name = 'quiz_assignments'
       and column_name = 'question_types'
  ) then
    raise notice '0021: question_types missing; 0020 will create it';
    return;
  end if;

  -- Drop only CHECK constraints whose definition mentions question_types.
  -- This removes 0020's four-style check (or a partial-run check) BEFORE data
  -- is rewritten, so `direct` values are never blocked mid-update.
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

  -- Map aliases, then keep each value's first occurrence: duplicates collapse
  -- while the original relative order is preserved. A session-local helper is
  -- used instead of a LATERAL subquery because PostgreSQL forbids a LATERAL
  -- FROM item from referencing the UPDATE target alias (`qa`). pg_temp keeps
  -- this portable and leaves no permanent object behind.
  execute $ddl$
    create or replace function pg_temp.normalize_assignment_styles(
      p_types text[],
      p_aliases text[]
    )
    returns text[]
    language sql
    immutable
    as $fn$
      select coalesce(
               array_agg(d.v order by d.ord),
               '{}'::text[]
             )
        from (
          select distinct on (m.v) m.v, m.ord
            from (
              select case
                       when t.v = any(p_aliases) then 'direct'::text
                       else t.v
                     end as v,
                     t.ord
                from unnest(p_types) with ordinality as t(v, ord)
            ) m
           order by m.v, m.ord
        ) d
    $fn$
  $ddl$;

  execute $ddl$
    update public.quiz_assignments qa
       set question_types = pg_temp.normalize_assignment_styles(qa.question_types, $1)
     where qa.question_types is not null
       and qa.question_types is distinct from
           pg_temp.normalize_assignment_styles(qa.question_types, $1)
  $ddl$
  using v_aliases;

  -- Re-add the canonical five-style check whether or not 0020 ran first.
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
