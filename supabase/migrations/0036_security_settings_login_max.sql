-- Login attempts per IP were hard-coded at 5 in code, so the admin-managed
-- auth max (30) was ignored and users hit the limit after ~3 taps (each tap
-- can fire more than one auth call). Move the login cap into the same
-- settings table as every other rate limit.

alter table public.security_settings
  add column if not exists rate_limit_login_max integer not null default 30;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'security_settings_rate_limit_login_max_check'
  ) then
    alter table public.security_settings
      add constraint security_settings_rate_limit_login_max_check
      check (rate_limit_login_max between 1 and 100000);
  end if;
end
$$;

comment on column public.security_settings.rate_limit_login_max is
  'Per-IP sign-in attempts allowed in the login window (15 min). Admin-managed; code must read this, never a hard-coded value.';
