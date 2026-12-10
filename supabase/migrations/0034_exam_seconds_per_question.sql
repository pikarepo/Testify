-- Per-question exam timing replaces the flat whole-test duration.
-- Total time = exam_seconds_per_question × question count, so a test with
-- 100 MCQs at the default 60s gets 100 minutes regardless of test size.
-- Existing attempts keep their stored expires_at; only new attempts use it.

alter table public.security_settings
  add column if not exists exam_seconds_per_question integer not null default 60
    check (exam_seconds_per_question between 5 and 600);

-- Backfill from the legacy flat value only when it held the old 1-min-per-
-- question equivalent is unsafe (45 was a whole-test total), so keep 60.
alter table public.security_settings
  drop column if exists exam_duration_minutes;
