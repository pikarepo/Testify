-- Supabase flags views that run with the creator's privileges. The overview
-- only reads catalog tables, so it must use the querying user's permissions
-- and RLS instead of SECURITY DEFINER semantics.

do $$
begin
  -- The view may not exist yet on an older server, and a later migration may
  -- have replaced it. Both cases are safe to skip.
  if to_regclass('public.midterm_overview') is not null then
    execute 'alter view public.midterm_overview set (security_invoker = true)';
    execute 'revoke all on public.midterm_overview from public, anon, authenticated';
    execute 'grant select on public.midterm_overview to service_role';
  end if;
end;
$$;
