-- Multi-subject catalog: semesters, classes, subjects, chapters, topics,
-- questions and uploaded chapter content. All tables are service-role only
-- (RLS enabled with no public policies), matching the existing app_settings
-- tables.

create extension if not exists pgcrypto;

create table if not exists public.semesters (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  starts_on date,
  ends_on date,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.classes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  semester_id uuid not null references public.semesters(id) on delete cascade,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.subjects (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  description text not null default '',
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.class_subjects (
  class_id uuid not null references public.classes(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  primary key (class_id, subject_id)
);

alter table public.profiles
  add column if not exists class_id uuid references public.classes(id) on delete set null,
  add column if not exists semester_id uuid references public.semesters(id) on delete set null;

create table if not exists public.chapters (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects(id) on delete cascade,
  title text not null,
  description text not null default '',
  position integer not null default 0,
  weight_percent numeric(6, 2) not null default 0
    check (weight_percent >= 0 and weight_percent <= 100),
  created_at timestamptz not null default now()
);

create table if not exists public.topics (
  id uuid primary key default gen_random_uuid(),
  chapter_id uuid not null references public.chapters(id) on delete cascade,
  title text not null,
  description text not null default '',
  position integer not null default 0,
  weight_percent numeric(6, 2) not null default 0
    check (weight_percent >= 0 and weight_percent <= 100),
  created_at timestamptz not null default now()
);

create table if not exists public.questions (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects(id) on delete cascade,
  chapter_id uuid not null references public.chapters(id) on delete cascade,
  topic_id uuid not null references public.topics(id) on delete cascade,
  prompt text not null,
  concept text not null default '',
  difficulty text not null default 'moderate'
    check (difficulty in ('easy', 'moderate', 'difficult')),
  type text not null default 'conceptual'
    check (type in ('conceptual', 'scenario', 'application', 'analytical')),
  options jsonb not null,
  correct_option integer not null check (correct_option between 0 and 3),
  position integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.chapter_contents (
  id uuid primary key default gen_random_uuid(),
  chapter_id uuid not null references public.chapters(id) on delete cascade,
  title text not null,
  kind text not null default 'pdf' check (kind in ('pdf', 'link', 'note')),
  storage_path text,
  url text,
  mime_type text,
  size_bytes bigint,
  uploaded_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.attempts
  add column if not exists subject_id uuid references public.subjects(id) on delete set null,
  add column if not exists chapter_id uuid references public.chapters(id) on delete set null;

create index if not exists idx_classes_semester on public.classes(semester_id);
create index if not exists idx_class_subjects_subject on public.class_subjects(subject_id);
create index if not exists idx_chapters_subject on public.chapters(subject_id, position);
create index if not exists idx_topics_chapter on public.topics(chapter_id, position);
create index if not exists idx_questions_subject on public.questions(subject_id);
create index if not exists idx_questions_chapter on public.questions(chapter_id);
create index if not exists idx_questions_topic on public.questions(topic_id);
create index if not exists idx_chapter_contents_chapter on public.chapter_contents(chapter_id);

alter table public.semesters enable row level security;
alter table public.classes enable row level security;
alter table public.subjects enable row level security;
alter table public.class_subjects enable row level security;
alter table public.chapters enable row level security;
alter table public.topics enable row level security;
alter table public.questions enable row level security;
alter table public.chapter_contents enable row level security;

-- Private bucket for uploaded chapter PDFs. The API uses the service-role key
-- to read/write; browsers only receive short-lived signed URLs.
insert into storage.buckets (id, name, public)
values ('chapter-content', 'chapter-content', false)
on conflict (id) do nothing;
