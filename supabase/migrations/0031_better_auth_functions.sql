-- Move profile creation off Supabase's auth.users trigger and onto Better Auth's
-- "user" table, then assert the Postgres-side RPCs survived the baseline.
--
-- The grading and import logic stays in SQL (constraint C). This migration does
-- not reimplement it: it only re-points identity and verifies the functions a
-- fresh install must have. PostgREST's `notify pgrst` in older migrations is a
-- no-op on self-hosted Postgres, so no listener is required.

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $handle$
begin
  insert into public.profiles (id, email, full_name, role)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.name, new.email, ''),
    'student'
  )
  on conflict (id) do nothing;
  return new;
end;
$handle$;

-- Supabase's trigger is removed when the schema exists; the Better Auth table
-- gets the equivalent trigger so a profile always exists before resolveActor.
do $handle$
begin
  if to_regclass('auth.users') is not null then
    execute 'drop trigger if exists on_auth_user_created on auth.users';
  end if;
end
$handle$;

drop trigger if exists on_better_auth_user_created on public."user";
create trigger on_better_auth_user_created
  after insert on public."user"
  for each row execute function public.handle_new_user();

-- These RPCs must remain Postgres functions (constraint C).
do $handle$
declare
  missing text;
begin
  select string_agg(name, ', ')
    into missing
  from unnest(array[
    'submit_attempt',
    'import_catalog_bulk',
    'catalog_question_counts',
    'catalog_question_stats',
    'consume_class_enrollment_code'
  ]) as name
  where not exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = name
  );

  if missing is not null then
    raise exception 'missing required Postgres function(s): %', missing;
  end if;
end
$handle$;

do $handle$
begin
  if to_regclass('public.midterm_overview') is null then
    raise exception 'public.midterm_overview is missing from the baseline';
  end if;
end
$handle$;
