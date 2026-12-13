-- Production agent layer: per-user tokens, generation jobs, quota counters,
-- audit log and DB-backed policy.
--
-- Trust model: the Main Server is the only verifier and the only writer. The
-- Agent Server never connects to this database; its JSON result arrives over an
-- authenticated WebSocket and must pass verification before any catalog write.
--
-- Applied migrations are immutable; this file is forward-only and idempotent.

-- ── Per-user tokens ──────────────────────────────────────────────────────────
-- Only a SHA-256 hash of the token is stored. The plaintext is shown once at
-- creation and never persisted, logged or returned again.
create table if not exists public.agent_user_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 2 and 80),
  token_prefix text not null check (char_length(token_prefix) between 4 and 24),
  token_hash text not null unique,
  scopes text[] not null default '{}'::text[],
  expires_at timestamptz,
  revoked_at timestamptz,
  last_used_at timestamptz,
  last_used_ip text,
  created_by_user_id uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists agent_user_tokens_user_idx
  on public.agent_user_tokens (user_id, created_at desc);

-- ── Generation jobs (admin and per-user work share one state machine) ────────
create table if not exists public.agent_generation_jobs (
  job_id uuid primary key,
  requested_by_user_id uuid not null references public.profiles (id) on delete cascade,
  requester_role text not null check (requester_role in ('admin', 'student')),
  token_id uuid references public.agent_user_tokens (id) on delete set null,
  kind text not null check (kind in ('questions', 'study_content')),
  visibility text not null check (visibility in ('catalog', 'private')),
  status text not null default 'queued' check (
    status in (
      'queued', 'assigned', 'running', 'building', 'verifying', 'pending_review',
      'approved', 'rejected', 'importing', 'completed', 'import_failed',
      'failed', 'cancelled', 'expired'
    )
  ),
  subject text not null,
  chapter_id uuid,
  structure jsonb,
  instruction text not null default '',
  source_text text,
  provider text,
  model text,
  agent_id text,
  attempts integer not null default 0,
  max_attempts integer not null default 3 check (max_attempts between 1 and 10),
  idempotency_key text,
  payload_sha256 text,
  question_count integer,
  verification_issues jsonb not null default '[]'::jsonb,
  import_result jsonb,
  result_payload jsonb,
  approved_by_user_id uuid references public.profiles (id) on delete set null,
  approved_at timestamptz,
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz
);

-- A caller-supplied idempotency key is unique per user, never globally.
create unique index if not exists agent_generation_jobs_idempotency_idx
  on public.agent_generation_jobs (requested_by_user_id, idempotency_key)
  where idempotency_key is not null;

create index if not exists agent_generation_jobs_status_idx
  on public.agent_generation_jobs (status, created_at desc);

create index if not exists agent_generation_jobs_user_idx
  on public.agent_generation_jobs (requested_by_user_id, created_at desc);

-- ── Quota counters (daily windows, incremented in the job transaction) ──────
create table if not exists public.agent_token_usage (
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null default current_date,
  jobs_requested integer not null default 0 check (jobs_requested >= 0),
  questions_generated integer not null default 0 check (questions_generated >= 0),
  primary key (user_id, day)
);

-- ── Append-only audit log for token and job mutations ───────────────────────
create table if not exists public.agent_audit_log (
  id bigserial primary key,
  actor_user_id uuid,
  token_id uuid,
  action text not null,
  job_id uuid,
  ip text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists agent_audit_log_actor_idx
  on public.agent_audit_log (actor_user_id, created_at desc);
create index if not exists agent_audit_log_job_idx
  on public.agent_audit_log (job_id);

-- ── DB-backed policy (single row, cached in memory like security settings) ──
create table if not exists public.agent_policies (
  id text primary key,
  config jsonb not null,
  updated_by_user_id uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);

-- ── Lockdown: same deny-by-default model as migration 0032 ──────────────────
do $$
declare
  relation text;
begin
  foreach relation in array array[
    'agent_user_tokens',
    'agent_generation_jobs',
    'agent_token_usage',
    'agent_audit_log',
    'agent_policies'
  ]
  loop
    execute format('alter table public.%I enable row level security', relation);

    if to_regrole('anon') is not null then
      execute format('revoke all on table public.%I from anon', relation);
    end if;
    if to_regrole('authenticated') is not null then
      execute format('revoke all on table public.%I from authenticated', relation);
    end if;
  end loop;
end $$;

do $$
begin
  if to_regrole('service_role') is not null then
    grant all on table public.agent_user_tokens to service_role;
    grant all on table public.agent_generation_jobs to service_role;
    grant all on table public.agent_token_usage to service_role;
    grant all on table public.agent_audit_log to service_role;
    grant all on table public.agent_policies to service_role;
    grant usage, select on sequence public.agent_audit_log_id_seq to service_role;
  end if;
end $$;
