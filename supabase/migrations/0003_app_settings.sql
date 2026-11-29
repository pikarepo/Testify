-- Historical migration only. 0013/0014 replace every JSON key with typed
-- tables and drop this table; kept here for migration history.
--
-- Admin-managed access and rate-limit settings.
-- Only the service role reads/writes this table; RLS has no public policies.

create table if not exists public.app_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null
);

alter table public.app_settings enable row level security;

comment on table public.app_settings is
  'Application settings written from the admin dashboard, e.g. allowed email domains and rate limits.';
