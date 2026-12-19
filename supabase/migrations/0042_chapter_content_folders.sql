-- Study content folders: admins can group chapter content (PDF, image, ZIP,
-- link, note) into named folders. Files can still live directly in a chapter
-- (folder_id is null), so the existing flat upload flow stays the default.
--
-- Deleting a folder keeps its content: the file moves back to the chapter root.
-- The composite foreign key makes sure a file can only point at a folder in the
-- same chapter, even if the API is bypassed.

create table if not exists public.chapter_content_folders (
  id uuid primary key default gen_random_uuid(),
  chapter_id uuid not null references public.chapters(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  created_at timestamptz not null default now(),
  constraint chapter_content_folders_id_chapter_unique unique (id, chapter_id)
);

create unique index if not exists chapter_content_folders_chapter_name_unique
  on public.chapter_content_folders (chapter_id, lower(name));

create index if not exists chapter_content_folders_chapter_created
  on public.chapter_content_folders (chapter_id, created_at, id);

alter table public.chapter_contents
  add column if not exists folder_id uuid;

do $$
begin
  if not exists (
    select 1
      from pg_constraint
     where conname = 'chapter_contents_folder_same_chapter_fk'
  ) then
    alter table public.chapter_contents
      add constraint chapter_contents_folder_same_chapter_fk
      foreign key (folder_id, chapter_id)
      references public.chapter_content_folders (id, chapter_id)
      on delete set null (folder_id);
  end if;
end $$;

create index if not exists idx_chapter_contents_folder
  on public.chapter_contents (folder_id);

create index if not exists idx_chapter_contents_chapter_folder
  on public.chapter_contents (chapter_id, folder_id);

alter table public.chapter_content_folders enable row level security;

do $grants$
begin
  if to_regrole('service_role') is null then
    return;
  end if;
  grant select, insert, update, delete on public.chapter_content_folders to service_role;
end
$grants$;
