-- Split the old mixed "quiz assignment" into two clear jobs:
--
-- 1. File assignments (assignment_type = 'file_assignment'): the teacher
--    uploads one PDF for the designated class, expiry is due_at, and each
--    student submits one PDF or ZIP file. No online attempt is started.
-- 2. Quizzes (assignment_type = 'quiz', the historic default): online
--    questions as before, plus a teacher-set number of attempts
--    (max_attempts, null = fall back to the global exam policy).
--
-- Legacy rows keep assignment_type = 'quiz' and keep working unchanged.

alter table public.quiz_assignments
  add column if not exists assignment_type text not null default 'quiz',
  add column if not exists max_attempts integer,
  add column if not exists instruction_file_path text,
  add column if not exists instruction_file_title text not null default '',
  add column if not exists instruction_file_mime_type text,
  add column if not exists instruction_file_size_bytes integer;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'quiz_assignments_assignment_type_check'
  ) then
    alter table public.quiz_assignments
      add constraint quiz_assignments_assignment_type_check
      check (assignment_type in ('quiz', 'file_assignment'));
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'quiz_assignments_max_attempts_check'
  ) then
    alter table public.quiz_assignments
      add constraint quiz_assignments_max_attempts_check
      check (max_attempts is null or max_attempts between 1 and 50);
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'quiz_assignments_instruction_file_check'
  ) then
    alter table public.quiz_assignments
      add constraint quiz_assignments_instruction_file_check
      check (
        (instruction_file_path is null)
        or (
          instruction_file_mime_type = 'application/pdf'
          and instruction_file_size_bytes is not null
          and instruction_file_size_bytes > 0
        )
      );
  end if;
end;
$$;

create index if not exists quiz_assignments_type_class_idx
  on public.quiz_assignments (assignment_type, class_id, is_active);

-- A file assignment submission is one student file (PDF or ZIP), stored next
-- to the older photographed-page rows so legacy quiz papers keep working.
alter table public.assignment_submissions
  add column if not exists file_path text,
  add column if not exists file_name text not null default '',
  add column if not exists file_mime_type text,
  add column if not exists file_size_bytes integer;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'assignment_submissions_file_check'
  ) then
    alter table public.assignment_submissions
      add constraint assignment_submissions_file_check
      check (
        (file_path is null)
        or (
          file_mime_type in ('application/pdf', 'application/zip', 'application/x-zip-compressed')
          and file_size_bytes is not null
          and file_size_bytes > 0
        )
      );
  end if;
end;
$$;
