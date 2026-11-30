-- Grant service_role access to all public schema tables, sequences, and functions.
-- Early migrations (0001, 0004, 0008, 0011) enabled RLS without explicit
-- GRANT statements to service_role (unlike 0013, 0014, and 0018), which causes
-- `42501: permission denied for table profiles` on clean Supabase projects
-- where service_role does not inherit table privileges automatically.
do $mig$
begin
  if to_regrole('service_role') is null then
    raise notice '0023: service_role does not exist; skipping grants';
    return;
  end if;

  grant usage on schema public to service_role;
  grant select, insert, update, delete on all tables in schema public to service_role;
  grant usage, select on all sequences in schema public to service_role;
  grant execute on all functions in schema public to service_role;

  alter default privileges in schema public
    grant select, insert, update, delete on tables to service_role;
  alter default privileges in schema public
    grant usage, select on sequences to service_role;
end
$mig$;

notify pgrst, 'reload schema';
