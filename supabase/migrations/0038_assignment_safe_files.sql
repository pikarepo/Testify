-- File assignments may hold more than PDF/ZIP, but only safe file types.
-- These checks match the server allowlist in local-content-storage.ts.
-- Programs, installers, scripts and web pages stay blocked here too.

alter table public.quiz_assignments
  drop constraint if exists quiz_assignments_instruction_file_check;

alter table public.quiz_assignments
  add constraint quiz_assignments_instruction_file_check
  check (
    instruction_file_path is null
    or (
      instruction_file_mime_type in (
        'application/pdf',
        'image/png',
        'image/jpeg',
        'image/webp',
        'image/gif',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        'application/msword',
        'application/vnd.ms-excel',
        'application/vnd.ms-powerpoint',
        'application/vnd.oasis.opendocument.text',
        'text/csv',
        'text/plain',
        'audio/mpeg',
        'audio/wav',
        'video/mp4',
        'video/quicktime',
        'video/webm',
        'application/rtf',
        'application/zip',
        'application/x-zip-compressed'
      )
      and instruction_file_size_bytes is not null
      and instruction_file_size_bytes > 0
    )
  );

alter table public.assignment_submissions
  drop constraint if exists assignment_submissions_file_check;

alter table public.assignment_submissions
  add constraint assignment_submissions_file_check
  check (
    file_path is null
    or (
      file_mime_type in (
        'application/pdf',
        'image/png',
        'image/jpeg',
        'image/webp',
        'image/gif',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        'application/msword',
        'application/vnd.ms-excel',
        'application/vnd.ms-powerpoint',
        'application/vnd.oasis.opendocument.text',
        'text/csv',
        'text/plain',
        'audio/mpeg',
        'audio/wav',
        'video/mp4',
        'video/quicktime',
        'video/webm',
        'application/rtf',
        'application/zip',
        'application/x-zip-compressed'
      )
      and file_size_bytes is not null
      and file_size_bytes > 0
    )
  );
