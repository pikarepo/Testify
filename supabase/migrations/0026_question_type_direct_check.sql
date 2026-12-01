-- Allow the fifth question style in the database.
--
-- 0021 normalised legacy `diect` rows and widened the CHECK on
-- quiz_assignments.question_types, but never changed the CHECK on
-- questions.type itself (created in 0004). Any INSERT with type='direct'
-- therefore failed with `violates check constraint "questions_type_check"`
-- even though the API and frontend treat `direct` as a valid style.
--
-- Replay-safe: the constraint is discovered by name/definition, skipped when
-- it already allows `direct`, and recreated with the same name otherwise.

do $mig$
declare
  v_rel regclass;
  v_name text;
  v_definition text;
begin
  v_rel := to_regclass('public.questions');
  if v_rel is null then
    raise notice '0026: public.questions missing; skipping type CHECK repair';
    return;
  end if;

  if not exists (
    select 1
      from information_schema.columns
     where table_schema = 'public'
       and table_name = 'questions'
       and column_name = 'type'
  ) then
    raise notice '0026: public.questions.type missing; skipping type CHECK repair';
    return;
  end if;

  select c.conname, pg_get_constraintdef(c.oid)
    into v_name, v_definition
    from pg_constraint c
   where c.conrelid = v_rel
     and c.contype = 'c'
     and (c.conname = 'questions_type_check'
          or (pg_get_constraintdef(c.oid) ilike '%type%'
              and pg_get_constraintdef(c.oid) not ilike '%difficulty%'))
   order by case when c.conname = 'questions_type_check' then 0 else 1 end
   limit 1;

  if v_name is null then
    raise notice '0026: no questions.type CHECK found; nothing to repair';
    return;
  end if;

  if v_definition ilike '%direct%' then
    raise notice '0026: questions.type CHECK already allows direct';
    return;
  end if;

  execute format('alter table public.questions drop constraint %I', v_name);
  execute $ddl$
    alter table public.questions
      add constraint questions_type_check
      check (type in ('conceptual', 'scenario', 'application', 'analytical', 'direct'))
  $ddl$;
end
$mig$;

notify pgrst, 'reload schema';
