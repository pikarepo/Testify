-- Midterms as first-class relational data.
-- Previously they lived in app_settings.value->'midterms', which meant no
-- foreign keys, no uniqueness, no indexes and no SQL-side counting.

do $mig$
begin
  -- A later migration (0011) removes the uuid[] columns. If that already
  -- happened, this historical migration must be a no-op so it can be applied
  -- safely to databases at different migration levels.
  if to_regclass('public.midterms') is not null
     and not exists (
       select 1
       from information_schema.columns
       where table_schema = 'public'
         and table_name = 'midterms'
         and column_name = 'subject_ids'
     ) then
    raise notice 'midterms already uses junction tables; skipping 0008';
    return;
  end if;

create table if not exists public.midterms (
  id uuid primary key default gen_random_uuid(),
  semester_id uuid not null references public.semesters(id) on delete cascade,
  code text not null,
  name text not null,
  position integer not null default 0,
  is_active boolean not null default true,
  subject_ids uuid[] not null default '{}',
  chapter_ids uuid[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint midterms_code_unique unique (semester_id, code)
);

create index if not exists midterms_semester_idx
  on public.midterms (semester_id, position, name);
create index if not exists midterms_active_idx
  on public.midterms (is_active) where is_active;
create index if not exists midterms_subject_ids_idx
  on public.midterms using gin (subject_ids);
create index if not exists midterms_chapter_ids_idx
  on public.midterms using gin (chapter_ids);

alter table public.midterms enable row level security;

comment on table public.midterms is
  'Exam periods. Each midterm owns its subjects, chapters and graded quiz assignments.';

-- Migrate the existing app_settings JSON. Arrays are converted with explicit
-- casts so malformed legacy ids fail loudly instead of being stored silently.
-- Insert-only: replaying this file must never overwrite API edits (or a row
-- that now owns the same semester + code) with stale JSON from app_settings.
insert into public.midterms (
  id, semester_id, code, name, position, is_active,
  subject_ids, chapter_ids, created_at, updated_at
)
select
  (elem->>'id')::uuid,
  (elem->>'semesterId')::uuid,
  elem->>'code',
  elem->>'name',
  coalesce((elem->>'position')::int, 0),
  coalesce((elem->>'isActive')::boolean, true),
  coalesce(array(select value::uuid from jsonb_array_elements_text(coalesce(elem->'subjectIds', '[]'::jsonb))), '{}'),
  coalesce(array(select value::uuid from jsonb_array_elements_text(coalesce(elem->'chapterIds', '[]'::jsonb))), '{}'),
  coalesce((elem->>'createdAt')::timestamptz, now()),
  coalesce((elem->>'updatedAt')::timestamptz, now())
from public.app_settings settings
cross join lateral jsonb_array_elements(coalesce(settings.value->'midterms', '[]'::jsonb)) as elem
where settings.key = 'midterms'
-- A bare DO NOTHING covers both unique keys (id and semester_id + code).
-- Existing rows are the source of truth on every replay.
on conflict do nothing;

-- The import RPC still writes the legacy JSON row. Keep it mirrored into the
-- relational table until that RPC is rewritten; the app itself reads/writes
-- public.midterms directly.
create or replace function public.sync_midterms_from_settings()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Non-destructive one-way backfill for the legacy import RPC only.
  -- API-created midterms are the source of truth and must never be deleted or
  -- overwritten by stale JSON from an old payload.
  if new.key = 'midterms' then
    insert into public.midterms (
      id, semester_id, code, name, position, is_active,
      subject_ids, chapter_ids, created_at, updated_at
    )
    select
      (elem->>'id')::uuid,
      (elem->>'semesterId')::uuid,
      elem->>'code',
      elem->>'name',
      coalesce((elem->>'position')::int, 0),
      coalesce((elem->>'isActive')::boolean, true),
      coalesce(array(select value::uuid from jsonb_array_elements_text(coalesce(elem->'subjectIds', '[]'::jsonb))), '{}'),
      coalesce(array(select value::uuid from jsonb_array_elements_text(coalesce(elem->'chapterIds', '[]'::jsonb))), '{}'),
      coalesce((elem->>'createdAt')::timestamptz, now()),
      coalesce((elem->>'updatedAt')::timestamptz, now())
    from jsonb_array_elements(coalesce(new.value->'midterms', '[]'::jsonb)) as elem
    on conflict (id) do nothing;
  end if;
  return new;
end;
$$;

revoke all on function public.sync_midterms_from_settings() from public, anon, authenticated;

drop trigger if exists app_settings_midterms_sync on public.app_settings;
create trigger app_settings_midterms_sync
after insert or update of value on public.app_settings
for each row execute function public.sync_midterms_from_settings();

-- SQL view with live counts, so Supabase/Table Editor and the app can inspect
-- how much data each midterm scopes without counting rows in JavaScript.
create or replace view public.midterm_overview with (security_invoker = true) as
select
  m.id,
  m.semester_id,
  s.name as semester_name,
  m.code,
  m.name,
  m.position,
  m.is_active,
  m.subject_ids,
  m.chapter_ids,
  cardinality(m.subject_ids) as subject_count,
  cardinality(m.chapter_ids) as chapter_count,
  (
    select count(*)::bigint
    from public.chapters c
    where c.id = any(m.chapter_ids)
  ) as existing_chapter_count,
  (
    select count(*)::bigint
    from public.questions q
    where q.subject_id = any(m.subject_ids)
      and q.chapter_id = any(m.chapter_ids)
  ) as question_count,
  (
    select count(*)::bigint
    from public.app_settings settings
    cross join lateral jsonb_array_elements(
      case when jsonb_typeof(settings.value) = 'array' then settings.value else '[]'::jsonb end
    ) as assignment
    where settings.key = 'quiz_assignments'
      and assignment->>'midtermId' = m.id::text
  ) as assignment_count,
  m.created_at,
  m.updated_at
from public.midterms m
left join public.semesters s on s.id = m.semester_id;

end;
$mig$;
