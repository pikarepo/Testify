-- Standardised-test controls: per-attempt deadline, autosaved draft answers,
-- instructor extensions, and voiding. Run after 0001_init.sql.

alter table public.attempts
  add column if not exists expires_at timestamptz,
  add column if not exists draft_answers jsonb not null default '[]'::jsonb,
  add column if not exists voided_at timestamptz,
  add column if not exists void_reason text,
  add column if not exists extended_seconds integer not null default 0;

-- Backfill in-progress attempts created before deadlines existed so they can
-- still be submitted (or extended) instead of being stuck without a limit.
update public.attempts
   set expires_at = started_at + interval '45 minutes'
 where expires_at is null
   and status = 'in_progress';

-- At most one live attempt per student is enforced by the API; this index
-- keeps the resume lookup cheap.
create index if not exists attempts_active_idx
  on public.attempts (student_id)
  where status = 'in_progress' and voided_at is null;

-- Grade + responses are written in one transaction so an attempt can never be
-- marked submitted without its per-question evidence. Drafts are cleared and
-- voided attempts can no longer be submitted.
create or replace function public.submit_attempt(
  p_attempt_id uuid,
  p_student_id uuid,
  p_submitted_at timestamptz,
  p_correct integer,
  p_wrong integer,
  p_unanswered integer,
  p_score numeric,
  p_percentage numeric,
  p_duration integer,
  p_responses jsonb
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_updated integer;
begin
  update public.attempts
     set status = 'submitted',
         correct_count = p_correct,
         wrong_count = p_wrong,
         unanswered_count = p_unanswered,
         score = p_score,
         percentage = p_percentage,
         duration_seconds = p_duration,
         submitted_at = p_submitted_at,
         draft_answers = '[]'::jsonb
   where id = p_attempt_id
     and student_id = p_student_id
     and status = 'in_progress'
     and voided_at is null;

  get diagnostics v_updated = row_count;
  if v_updated = 0 then
    raise exception 'ATTEMPT_NOT_SUBMITTABLE' using errcode = 'P0001';
  end if;

  insert into public.attempt_responses (
    attempt_id, student_id, question_id, category_id, concept, difficulty,
    prompt, options, selected_option, correct_option, is_correct,
    time_spent_seconds, position, submitted_at
  )
  select
    p_attempt_id, p_student_id, r.question_id, r.category_id, r.concept, r.difficulty,
    r.prompt, r.options, r.selected_option, r.correct_option, r.is_correct,
    coalesce(r.time_spent_seconds, 0), r.position, p_submitted_at
  from jsonb_to_recordset(p_responses) as r(
    question_id text, category_id text, concept text, difficulty text, prompt text,
    options jsonb, selected_option integer, correct_option integer, is_correct boolean,
    time_spent_seconds integer, position integer
  )
  on conflict (attempt_id, question_id) do nothing;
end;
$$;

revoke all on function public.submit_attempt(
  uuid, uuid, timestamptz, integer, integer, integer, numeric, numeric, integer, jsonb
) from anon, authenticated;
grant execute on function public.submit_attempt(
  uuid, uuid, timestamptz, integer, integer, integer, numeric, numeric, integer, jsonb
) to service_role;
