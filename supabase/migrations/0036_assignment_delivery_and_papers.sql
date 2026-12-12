-- Assignment delivery options and non-MCQ paper submissions.
--
-- 1. A quiz assignment can now be marked or unmarked, target the whole class or
--    a chosen set of students, require an access password, and accept a scanned
--    paper instead of (or in addition to) an online attempt.
-- 2. Students upload one image per paper page. Instructors annotate those pages
--    with freehand ink; the strokes are stored as normalised JSON so the same
--    annotation renders at any size.

alter table public.quiz_assignments
  add column if not exists is_marked boolean not null default true,
  add column if not exists target_all boolean not null default true,
  add column if not exists paper_upload_enabled boolean not null default false,
  add column if not exists access_password_hash text;

-- Whole-class is the historic behaviour: legacy rows keep target_all = true and
-- their single student_id is still honoured by the service layer.
create table if not exists public.quiz_assignment_students (
  assignment_id uuid not null references public.quiz_assignments(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  primary key (assignment_id, student_id)
);

create index if not exists quiz_assignment_students_student_idx
  on public.quiz_assignment_students (student_id);

alter table public.quiz_assignment_students enable row level security;
grant select, insert, update, delete on public.quiz_assignment_students to service_role;

-- One submission row per student per assignment; pages hang off it.
create table if not exists public.assignment_submissions (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.quiz_assignments(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'draft'
    check (status in ('draft', 'submitted')),
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (assignment_id, student_id)
);

create index if not exists assignment_submissions_assignment_idx
  on public.assignment_submissions (assignment_id, status);
create index if not exists assignment_submissions_student_idx
  on public.assignment_submissions (student_id);

alter table public.assignment_submissions enable row level security;
grant select, insert, update, delete on public.assignment_submissions to service_role;

create table if not exists public.assignment_submission_pages (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.assignment_submissions(id) on delete cascade,
  storage_path text not null,
  mime_type text not null,
  size_bytes integer not null check (size_bytes > 0),
  page_index integer not null default 0,
  -- {"strokes":[{"color":"#...","width":n,"points":[{"x":0..1,"y":0..1}]}]}
  annotations jsonb not null default '{"strokes":[]}'::jsonb,
  annotated_by uuid references public.profiles(id) on delete set null,
  annotated_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists assignment_submission_pages_submission_idx
  on public.assignment_submission_pages (submission_id, page_index, created_at);

alter table public.assignment_submission_pages enable row level security;
grant select, insert, update, delete on public.assignment_submission_pages to service_role;
