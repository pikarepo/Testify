-- Harden the SECURITY DEFINER functions.
--
-- Two gaps this closes:
--
--   1. A function with `search_path = public` still resolves `pg_temp` first for
--      relations, because PostgreSQL puts the temp schema at the front of the
--      path unless it is listed. A temp object could then shadow a public table
--      inside a definer function. Listing `pg_temp` last removes that shadow.
--
--   2. PostgreSQL grants EXECUTE on every new function to PUBLIC. The API only
--      needs the owning role, and service_role where that role exists.
--
-- Function names and arguments come from the catalog (pg_proc), never from
-- input, and every identifier is quoted with %I. The loop is replay-safe: it
-- re-applies the same settings and grants nothing new.

do $mig$
declare
  v_fn record;
begin
  for v_fn in
    select p.proname,
           pg_get_function_identity_arguments(p.oid) as arguments
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.prosecdef
  loop
    execute format(
      'alter function public.%I(%s) set search_path = public, pg_temp',
      v_fn.proname,
      v_fn.arguments
    );
    execute format('revoke all on function public.%I(%s) from public', v_fn.proname, v_fn.arguments);
    if to_regrole('service_role') is not null then
      execute format(
        'grant execute on function public.%I(%s) to service_role',
        v_fn.proname,
        v_fn.arguments
      );
    end if;
  end loop;
end
$mig$;
