-- Reconcile public.profiles with the live schema and the Phase 4 decisions.
--
-- Live drift vs the repo migrations:
--   * role is text (the repo used the user_role enum)
--   * created_at is timestamp without time zone
--   * the live-only columns last_login, is_blocked, banned_until exist
--   * profiles.id still references auth.users, which does not exist on a
--     self-hosted Postgres
--
-- Phase 4 decision (2026-12-06): keep last_login, is_blocked and banned_until.
-- They carry live data and no application code reads them, so adding them to
-- the baseline is lossless. Drop them in a later migration if that changes.

-- 1. Detach profiles from Supabase's auth.users so the table works on plain
--    Postgres. Better Auth owns identity now and supplies profiles.id.
do $profiles$
declare
  constraint_name text;
begin
  for constraint_name in
    select conname
    from pg_constraint
    where conrelid = 'public.profiles'::regclass
      and contype = 'f'
      and confrelid = to_regclass('auth.users')
  loop
    execute format('alter table public.profiles drop constraint %I', constraint_name);
  end loop;
end
$profiles$;

-- 2. Convert role from the enum to text, matching the live column.
do $profiles$
declare
  role_type text;
begin
  select udt_name
    into role_type
  from information_schema.columns
  where table_schema = 'public'
    and table_name = 'profiles'
    and column_name = 'role';

  if role_type = 'user_role' then
    alter table public.profiles alter column role drop default;
    alter table public.profiles alter column role type text using role::text;
  end if;
end
$profiles$;

drop type if exists public.user_role;

alter table public.profiles alter column role set default 'student';
update public.profiles
set role = 'student'
where role is null or role not in ('student', 'admin');
alter table public.profiles alter column role set not null;

do $profiles$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.profiles'::regclass
      and conname = 'profiles_role_check'
  ) then
    alter table public.profiles
      add constraint profiles_role_check check (role in ('student', 'admin'));
  end if;
end
$profiles$;

-- 3. Email must be present for every profile (live drift: nullable).
do $profiles$
begin
  if exists (select 1 from public.profiles where email is null) then
    raise exception
      'public.profiles.email contains NULL values; resolve them before applying 0030';
  end if;
end
$profiles$;

alter table public.profiles alter column email set not null;

-- 4. Normalise created_at to timestamptz (interpret the old value as UTC).
do $profiles$
declare
  created_type text;
begin
  select data_type
    into created_type
  from information_schema.columns
  where table_schema = 'public'
    and table_name = 'profiles'
    and column_name = 'created_at';

  if created_type = 'timestamp without time zone' then
    alter table public.profiles
      alter column created_at type timestamptz
      using created_at at time zone 'UTC';
  end if;
end
$profiles$;

-- 5. Keep the live-only columns (decision 2026-12-06).
alter table public.profiles
  add column if not exists last_login timestamp without time zone;
alter table public.profiles
  add column if not exists is_blocked boolean not null default false;
alter table public.profiles
  add column if not exists banned_until timestamp without time zone;
