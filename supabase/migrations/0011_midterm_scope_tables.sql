-- Replace uuid[] scope columns with proper many-to-many tables.
-- Each midterm can have a different subject/chapter scope per class, and the
-- database now enforces referential integrity for every scoped id.

do $mig$
begin
  -- If the array columns are already gone, this migration has been applied.
  -- Skipping keeps the view that a later migration installed intact.
  if to_regclass('public.midterms') is not null
     and not exists (
       select 1
       from information_schema.columns
       where table_schema = 'public'
         and table_name = 'midterms'
         and column_name = 'subject_ids'
     ) then
    raise notice 'midterm scope already relational; skipping 0011';
    return;
  end if;

create table if not exists public.midterm_subjects (
  midterm_id uuid not null references public.midterms(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  primary key (midterm_id, subject_id)
);

create table if not exists public.midterm_chapters (
  midterm_id uuid not null references public.midterms(id) on delete cascade,
  chapter_id uuid not null references public.chapters(id) on delete cascade,
  primary key (midterm_id, chapter_id)
);

create index if not exists midterm_subjects_subject_idx
  on public.midterm_subjects (subject_id);
create index if not exists midterm_chapters_chapter_idx
  on public.midterm_chapters (chapter_id);

alter table public.midterm_subjects enable row level security;
alter table public.midterm_chapters enable row level security;

grant select, insert, update, delete on public.midterm_subjects to service_role;
grant select, insert, update, delete on public.midterm_chapters to service_role;

-- The old view depends on the array columns. Drop it first so the columns can
-- be removed; it is recreated below against the junction tables.
drop view if exists public.midterm_overview;

-- One-time backfill, guarded so this migration is safe to re-run after the
-- array columns have already been removed.
do $$
declare
  v_skipped bigint;
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'midterms' and column_name = 'subject_ids'
  ) then
    execute $sql$
      insert into public.midterm_subjects (midterm_id, subject_id)
      select m.id, s
      from public.midterms m
      cross join lateral unnest(coalesce(m.subject_ids, '{}'::uuid[])) as s
      where exists (select 1 from public.subjects where id = s)
      on conflict do nothing
    $sql$;

    execute $sql$
      select count(*)
      from public.midterms m
      cross join lateral unnest(coalesce(m.subject_ids, '{}'::uuid[])) as s
      where not exists (select 1 from public.subjects where id = s)
    $sql$ into v_skipped;
    if v_skipped > 0 then
      raise notice '0011: skipped % legacy subject id(s) with no matching public.subjects row', v_skipped;
    end if;

    execute 'alter table public.midterms drop column subject_ids';
  end if;

  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'midterms' and column_name = 'chapter_ids'
  ) then
    execute $sql$
      insert into public.midterm_chapters (midterm_id, chapter_id)
      select m.id, c
      from public.midterms m
      cross join lateral unnest(coalesce(m.chapter_ids, '{}'::uuid[])) as c
      where exists (select 1 from public.chapters where id = c)
      on conflict do nothing
    $sql$;

    execute $sql$
      select count(*)
      from public.midterms m
      cross join lateral unnest(coalesce(m.chapter_ids, '{}'::uuid[])) as c
      where not exists (select 1 from public.chapters where id = c)
    $sql$ into v_skipped;
    if v_skipped > 0 then
      raise notice '0011: skipped % legacy chapter id(s) with no matching public.chapters row', v_skipped;
    end if;

    execute 'alter table public.midterms drop column chapter_ids';
  end if;
end;
$$;

-- Legacy imports still write the old JSON blob. Mirror it into the relational
-- model without deleting or overwriting API-created midterms or their scopes.
create or replace function public.sync_midterms_from_settings()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_elem jsonb;
begin
  if new.key <> 'midterms' then
    return new;
  end if;

  for v_elem in select * from jsonb_array_elements(coalesce(new.value->'midterms', '[]'::jsonb))
  loop
    insert into public.midterms (
      id, semester_id, code, name, position, is_active, created_at, updated_at
    )
    values (
      (v_elem->>'id')::uuid,
      (v_elem->>'semesterId')::uuid,
      v_elem->>'code',
      v_elem->>'name',
      coalesce((v_elem->>'position')::int, 0),
      coalesce((v_elem->>'isActive')::boolean, true),
      coalesce((v_elem->>'createdAt')::timestamptz, now()),
      coalesce((v_elem->>'updatedAt')::timestamptz, now())
    )
    on conflict (id) do nothing;

    insert into public.midterm_subjects (midterm_id, subject_id)
    select (v_elem->>'id')::uuid, value::uuid
    from jsonb_array_elements_text(coalesce(v_elem->'subjectIds', '[]'::jsonb))
    where exists (select 1 from public.subjects where id = value::uuid)
    on conflict do nothing;

    insert into public.midterm_chapters (midterm_id, chapter_id)
    select (v_elem->>'id')::uuid, value::uuid
    from jsonb_array_elements_text(coalesce(v_elem->'chapterIds', '[]'::jsonb))
    where exists (select 1 from public.chapters where id = value::uuid)
    on conflict do nothing;
  end loop;

  return new;
end;
$$;

revoke all on function public.sync_midterms_from_settings() from public, anon, authenticated;

-- Counts now come from the junction tables, not from array cardinality.
create or replace view public.midterm_overview with (security_invoker = true) as
select
  m.id,
  m.semester_id,
  s.name as semester_name,
  m.code,
  m.name,
  m.position,
  m.is_active,
  (select coalesce(array_agg(ms.subject_id order by sub.name), '{}')
     from public.midterm_subjects ms
     join public.subjects sub on sub.id = ms.subject_id
    where ms.midterm_id = m.id) as subject_ids,
  (select coalesce(array_agg(mc.chapter_id order by ch.position, ch.title), '{}')
     from public.midterm_chapters mc
     join public.chapters ch on ch.id = mc.chapter_id
    where mc.midterm_id = m.id) as chapter_ids,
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

revoke all on public.midterm_overview from public, anon, authenticated;
grant select on public.midterm_overview to service_role;

end;
$mig$;
