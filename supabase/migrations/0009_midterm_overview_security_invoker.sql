-- Supabase flags views that run with the creator's privileges. The overview
-- only reads catalog tables, so it must use the querying user's permissions
-- and RLS instead of SECURITY DEFINER semantics.
alter view public.midterm_overview set (security_invoker = true);

revoke all on public.midterm_overview from public, anon, authenticated;
grant select on public.midterm_overview to service_role;
