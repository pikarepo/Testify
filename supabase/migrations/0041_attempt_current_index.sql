-- Saved question position for in-progress attempts.
--
-- The draft answers have always synced to the server, so a signed-in student
-- could resume on another device -- but the resume always opened question 1.
-- This column stores the question the student left on (0-based), written by
-- the same guarded progress update as the draft answers, so the position and
-- the answers can never disagree.
--
-- Existing attempts start at 0, which is exactly where they resumed before.

alter table public.attempts
  add column if not exists current_index integer not null default 0;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'attempts_current_index_nonnegative'
  ) then
    alter table public.attempts
      add constraint attempts_current_index_nonnegative
      check (current_index >= 0);
  end if;
end $$;
