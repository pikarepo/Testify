-- Add admin-managed exam policy columns to the security settings singleton.
-- These replace the EXAM_* environment variables; the API reads them from the
-- security settings cache after this migration.

alter table public.security_settings
  add column if not exists exam_duration_minutes integer not null default 45
    check (exam_duration_minutes between 1 and 480),
  add column if not exists exam_max_attempts integer not null default 3
    check (exam_max_attempts between 1 and 99),
  add column if not exists exam_pass_percentage integer not null default 50
    check (exam_pass_percentage between 0 and 100),
  add column if not exists exam_late_grace_seconds integer not null default 60
    check (exam_late_grace_seconds between 0 and 300);