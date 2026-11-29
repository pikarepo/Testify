-- Replace the remaining app_settings JSON blobs with first-class tables:
-- blocklist, quiz assignments (including their topic scope) and question media.
-- app_settings stays only for the small key/value security settings record.

-- ── Blocklist ─────────────────────────────────────────────────────────────────

create table if not exists public.blocked_users (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references public.profiles(id) on delete set null
);

create index if not exists blocked_users_updated_idx
  on public.blocked_users (updated_at desc);

alter table public.blocked_users enable row level security;
grant select, insert, update, delete on public.blocked_users to service_role;

do $$
begin
  if to_regclass('public.app_settings') is not null then
    insert into public.blocked_users (user_id, created_at, updated_at, created_by)
    select
      (v.user_id)::uuid,
      coalesce(settings.updated_at, now()),
      coalesce(settings.updated_at, now()),
      settings.updated_by
    from public.app_settings settings
    cross join lateral jsonb_array_elements_text(
      case when jsonb_typeof(settings.value->'userIds') = 'array'
        then settings.value->'userIds' else '[]'::jsonb end
    ) as v(user_id)
    where settings.key = 'blocklist'
      and exists (select 1 from public.profiles where id = (v.user_id)::uuid)
    on conflict (user_id) do nothing;
  end if;
end;
$$;

-- ── Quiz assignments ──────────────────────────────────────────────────────────

create table if not exists public.quiz_assignments (
  id uuid primary key,
  title text not null,
  description text not null default '',
  class_id uuid not null references public.classes(id) on delete cascade,
  midterm_id uuid references public.midterms(id) on delete set null,
  student_id uuid references public.profiles(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  chapter_id uuid references public.chapters(id) on delete set null,
  question_count integer not null check (question_count between 1 and 100),
  due_at timestamptz,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references public.profiles(id) on delete set null
);

-- Topic scope is relational too, so an assignment cannot point at a missing
-- topic through an unchecked uuid[] value.
create table if not exists public.quiz_assignment_topics (
  assignment_id uuid not null references public.quiz_assignments(id) on delete cascade,
  topic_id uuid not null references public.topics(id) on delete cascade,
  primary key (assignment_id, topic_id)
);

create index if not exists quiz_assignments_class_idx
  on public.quiz_assignments (class_id, is_active);
create index if not exists quiz_assignments_midterm_idx
  on public.quiz_assignments (midterm_id);
create index if not exists quiz_assignments_student_idx
  on public.quiz_assignments (student_id);
create index if not exists quiz_assignment_topics_topic_idx
  on public.quiz_assignment_topics (topic_id);

alter table public.quiz_assignments enable row level security;
alter table public.quiz_assignment_topics enable row level security;
grant select, insert, update, delete on public.quiz_assignments to service_role;
grant select, insert, update, delete on public.quiz_assignment_topics to service_role;

do $$
begin
  if to_regclass('public.app_settings') is not null then
    insert into public.quiz_assignments (
      id, title, description, class_id, midterm_id, student_id, subject_id,
      chapter_id, question_count, due_at, is_active, created_at, updated_at, created_by
    )
    select
      (a.v->>'id')::uuid,
      coalesce(a.v->>'title', 'Untitled quiz'),
      coalesce(a.v->>'description', ''),
      (a.v->>'classId')::uuid,
      case
        when nullif(a.v->>'midtermId', '') is not null
         and exists (select 1 from public.midterms where id = (a.v->>'midtermId')::uuid)
        then (a.v->>'midtermId')::uuid
      end,
      case
        when nullif(a.v->>'studentId', '') is not null
         and exists (select 1 from public.profiles where id = (a.v->>'studentId')::uuid)
        then (a.v->>'studentId')::uuid
      end,
      (a.v->>'subjectId')::uuid,
      case
        when nullif(a.v->>'chapterId', '') is not null
         and exists (select 1 from public.chapters where id = (a.v->>'chapterId')::uuid)
        then (a.v->>'chapterId')::uuid
      end,
      least(100, greatest(1, coalesce((a.v->>'questionCount')::int, 30))),
      nullif(a.v->>'dueAt', '')::timestamptz,
      coalesce((a.v->>'isActive')::boolean, true),
      coalesce((a.v->>'createdAt')::timestamptz, now()),
      coalesce((a.v->>'updatedAt')::timestamptz, now()),
      case
        when nullif(a.v->>'createdBy', '') is not null
         and exists (select 1 from public.profiles where id = (a.v->>'createdBy')::uuid)
        then (a.v->>'createdBy')::uuid
      end
    from public.app_settings settings
    cross join lateral jsonb_array_elements(
      case when jsonb_typeof(settings.value) = 'array' then settings.value else '[]'::jsonb end
    ) as a(v)
    where settings.key = 'quiz_assignments'
      and exists (select 1 from public.classes where id = (a.v->>'classId')::uuid)
      and exists (select 1 from public.subjects where id = (a.v->>'subjectId')::uuid)
    on conflict (id) do nothing;
  end if;
end;
$$;

do $$
begin
  if to_regclass('public.app_settings') is not null then
    insert into public.quiz_assignment_topics (assignment_id, topic_id)
    select (a.v->>'id')::uuid, (t.topic_id)::uuid
    from public.app_settings settings
    cross join lateral jsonb_array_elements(
      case when jsonb_typeof(settings.value) = 'array' then settings.value else '[]'::jsonb end
    ) as a(v)
    cross join lateral jsonb_array_elements_text(
      coalesce(a.v->'topicIds', '[]'::jsonb)
    ) as t(topic_id)
    where settings.key = 'quiz_assignments'
      and exists (select 1 from public.quiz_assignments where id = (a.v->>'id')::uuid)
      and exists (select 1 from public.topics where id = (t.topic_id)::uuid)
    on conflict do nothing;
  end if;
end;
$$;

-- ── Question assets ───────────────────────────────────────────────────────────

create table if not exists public.question_assets (
  question_id uuid primary key references public.questions(id) on delete cascade,
  image_path text,
  image_title text not null default '',
  image_mime_type text,
  image_size_bytes integer,
  pdf_path text,
  pdf_title text not null default '',
  pdf_mime_type text,
  pdf_size_bytes integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.question_assets enable row level security;
grant select, insert, update, delete on public.question_assets to service_role;

do $$
begin
  if to_regclass('public.app_settings') is not null then
    insert into public.question_assets (
      question_id,
      image_path, image_title, image_mime_type, image_size_bytes,
      pdf_path, pdf_title, pdf_mime_type, pdf_size_bytes,
      created_at, updated_at
    )
    select
      (j.key)::uuid,
      j.value->'image'->>'path',
      coalesce(j.value->'image'->>'title', ''),
      j.value->'image'->>'mimeType',
      (j.value->'image'->>'sizeBytes')::int,
      j.value->'pdf'->>'path',
      coalesce(j.value->'pdf'->>'title', ''),
      j.value->'pdf'->>'mimeType',
      (j.value->'pdf'->>'sizeBytes')::int,
      coalesce(settings.updated_at, now()),
      coalesce(settings.updated_at, now())
    from public.app_settings settings
    cross join lateral jsonb_each(
      case when jsonb_typeof(settings.value) = 'object' then settings.value else '{}'::jsonb end
    ) as j(key, value)
    where settings.key = 'question_assets'
      and exists (select 1 from public.questions where id = (j.key)::uuid)
    on conflict (question_id) do nothing;

    -- The JSON sources are now fully migrated.
    delete from public.app_settings
    where key in ('blocklist', 'quiz_assignments', 'question_assets');
  end if;
end;
$$;

-- The overview no longer needs to parse the old assignment JSON either.
drop view if exists public.midterm_overview;
create or replace view public.midterm_overview with (security_invoker = true) as
select
  m.id,
  m.semester_id,
  s.name as semester_name,
  m.code,
  m.name,
  m.position,
  m.is_active,
  (select count(*)::bigint from public.midterm_subjects where midterm_id = m.id) as subject_count,
  (select count(*)::bigint from public.midterm_chapters where midterm_id = m.id) as chapter_count,
  (
    select count(*)::bigint
    from public.chapters c
    where exists (
      select 1 from public.midterm_chapters mc
      where mc.midterm_id = m.id and mc.chapter_id = c.id
    )
  ) as existing_chapter_count,
  (
    select count(*)::bigint
    from public.questions q
    where exists (
      select 1 from public.midterm_subjects ms where ms.midterm_id = m.id and ms.subject_id = q.subject_id
    )
      and exists (
      select 1 from public.midterm_chapters mc where mc.midterm_id = m.id and mc.chapter_id = q.chapter_id
    )
  ) as question_count,
  (
    select count(*)::bigint
    from public.quiz_assignments a
    where a.midterm_id = m.id
  ) as assignment_count,
  m.created_at,
  m.updated_at
from public.midterms m
left join public.semesters s on s.id = m.semester_id;

revoke all on public.midterm_overview from public, anon, authenticated;
grant select on public.midterm_overview to service_role;
