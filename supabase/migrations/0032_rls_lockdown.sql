-- Phase 5: deny-by-default authorization.
--
-- Decision 5A keeps authorization in the application layer: the API connects
-- with one database role and looks up profiles/blocklist on every request.
-- Browser roles therefore need no table privileges. RLS stays enabled with no
-- permissive policies, so a future accidental grant still cannot read rows.
--
-- Applied migrations are immutable; this file is forward-only and idempotent.
-- Live Supabase policies are dropped here so the same end state reaches both
-- the live database and a fresh replay.

drop policy if exists "No client delete" on public.profiles;
drop policy if exists "No client insert" on public.profiles;
drop policy if exists "No client update" on public.profiles;
drop policy if exists "Users can insert own profile" on public.profiles;
drop policy if exists "Users can read own profile" on public.profiles;
drop policy if exists "Users can view own profile" on public.profiles;

do $$
declare
  relation record;
begin
  for relation in
    select c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind in ('r', 'p')
  loop
    execute format('alter table public.%I enable row level security', relation.relname);

    if to_regrole('anon') is not null then
      execute format('revoke all on table public.%I from anon', relation.relname);
    end if;
    if to_regrole('authenticated') is not null then
      execute format('revoke all on table public.%I from authenticated', relation.relname);
    end if;
  end loop;
end $$;

-- Table privileges were never granted to PUBLIC by default, but functions are
-- executable by PUBLIC unless revoked. Only the application role should be able
-- to call the RPCs.
do $$
begin
  if to_regrole('anon') is not null then
    execute 'revoke execute on all functions in schema public from anon';
  end if;
  if to_regrole('authenticated') is not null then
    execute 'revoke execute on all functions in schema public from authenticated';
  end if;
end $$;
