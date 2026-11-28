-- Physics testing platform: authentication profiles + test result storage.
-- Run this in the Supabase SQL editor (or `supabase db push`).

create extension if not exists pgcrypto;

do $$ begin
  create type public.user_role as enum ('student', 'admin');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.attempt_status as enum ('in_progress', 'submitted');
exception when duplicate_object then null; end $$;

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  full_name text not null default '',
  role public.user_role not null default 'student',
  created_at timestamptz not null default now()
);

create index if not exists profiles_role_idx on public.profiles (role);

create table if not exists public.attempts (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles (id) on delete cascade,
  status public.attempt_status not null default 'in_progress',
  mode text not null default 'graded',
  questions jsonb not null,
  question_count integer not null,
  correct_count integer not null default 0,
  wrong_count integer not null default 0,
  unanswered_count integer not null default 0,
  score numeric(6, 2) not null default 0,
  percentage numeric(5, 2) not null default 0,
  duration_seconds integer not null default 0,
  started_at timestamptz not null default now(),
  submitted_at timestamptz,
  constraint attempts_submitted_has_time
    check (status <> 'submitted' or submitted_at is not null)
);

create index if not exists attempts_student_idx on public.attempts (student_id, submitted_at desc);
create index if not exists attempts_status_idx on public.attempts (status);

create table if not exists public.attempt_responses (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.attempts (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  question_id text not null,
  category_id text not null,
  concept text not null,
  difficulty text not null check (difficulty in ('easy', 'moderate', 'difficult')),
  prompt text not null,
  options jsonb not null,
  selected_option integer check (selected_option between 0 and 3),
  correct_option integer not null check (correct_option between 0 and 3),
  is_correct boolean not null default false,
  time_spent_seconds integer not null default 0,
  position integer not null,
  submitted_at timestamptz not null default now(),
  unique (attempt_id, question_id)
);

create index if not exists attempt_responses_student_idx
  on public.attempt_responses (student_id, submitted_at desc);
create index if not exists attempt_responses_attempt_idx
  on public.attempt_responses (attempt_id);
create index if not exists attempt_responses_concept_idx
  on public.attempt_responses (category_id, concept);

-- Keep student profiles in sync when accounts are created directly in Supabase.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

alter table public.profiles enable row level security;
alter table public.attempts enable row level security;
alter table public.attempt_responses enable row level security;

-- Deny-by-default: all reads and writes go through the service-role API.
-- A permissive policy on attempts would expose the stored `questions` snapshot
-- (including correct answers) to anyone holding the public anon key, and a
-- self-update policy on profiles would let a student change their own role.
-- These drops make the migration idempotent if an earlier permissive version ran.
drop policy if exists "profiles read own" on public.profiles;
drop policy if exists "profiles update own name" on public.profiles;
drop policy if exists "attempts read own" on public.attempts;
drop policy if exists "attempts insert own" on public.attempts;
drop policy if exists "responses read own" on public.attempt_responses;

-- Grade + responses are written in one transaction so an attempt can never be
-- marked submitted without its per-question evidence.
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
         submitted_at = p_submitted_at
   where id = p_attempt_id
     and student_id = p_student_id
     and status = 'in_progress';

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
