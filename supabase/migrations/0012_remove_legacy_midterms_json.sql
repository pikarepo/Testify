-- Historical migration only. 0014 replaces this compatibility wrapper with a
-- direct relational importer and removes app_settings entirely.
--
-- Remove the last legacy midterm storage path.
-- The bulk import RPC still writes app_settings.value->'midterms'. Wrap it so
-- that JSON is immediately projected into public.midterms / junction tables
-- and then deleted. The sync trigger is no longer needed, and the overview
-- view no longer exposes array columns.

do $mig$
begin
  -- Nothing to wrap once the JSON table is gone. This also protects the newer
  -- relational importer from being renamed when this historical file is
  -- replayed on a database that already finished the cleanup.
  if to_regclass('public.app_settings') is null then
    raise notice 'app_settings already removed; skipping 0012';
    return;
  end if;

  if not exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'import_catalog_bulk_legacy'
      and pg_get_function_identity_arguments(p.oid) = 'payload jsonb'
  ) then
    if exists (
      select 1
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public'
        and p.proname = 'import_catalog_bulk'
        and pg_get_function_identity_arguments(p.oid) = 'payload jsonb'
        and pg_get_functiondef(p.oid) like '%public.app_settings%'
    ) then
      alter function public.import_catalog_bulk(jsonb) rename to import_catalog_bulk_legacy;
    else
      raise notice 'importer already relational; skipping 0012';
      return;
    end if;
  end if;

  drop trigger if exists app_settings_midterms_sync on public.app_settings;
drop function if exists public.sync_midterms_from_settings();

create or replace function public.import_catalog_bulk(payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_result jsonb;
  v_midterms jsonb;
  v_elem jsonb;
  v_midterm_id uuid;
  v_requested_midterm_id uuid;
  v_semester_id uuid;
  v_code text;
begin
  -- Legacy importer still returns the original result and writes the old JSON.
  v_result := public.import_catalog_bulk_legacy(payload);

  select value->'midterms' into v_midterms
  from public.app_settings
  where key = 'midterms';

  if v_midterms is not null then
    for v_elem in
      select * from jsonb_array_elements(
        case when jsonb_typeof(v_midterms) = 'array' then v_midterms else '[]'::jsonb end
      )
    loop
      v_requested_midterm_id := (v_elem->>'id')::uuid;
      v_semester_id := (v_elem->>'semesterId')::uuid;
      v_code := v_elem->>'code';

      -- Non-destructive: API edits remain the source of truth. RETURNING leaves
      -- v_midterm_id NULL when the insert loses a conflict, so scope rows are
      -- never written against a stale JSON id.
      insert into public.midterms (
        id, semester_id, code, name, position, is_active, created_at, updated_at
      )
      values (
        v_requested_midterm_id,
        v_semester_id,
        v_code,
        coalesce(v_elem->>'name', 'Midterm 1'),
        coalesce((v_elem->>'position')::int, 0),
        coalesce((v_elem->>'isActive')::boolean, true),
        coalesce((v_elem->>'createdAt')::timestamptz, now()),
        coalesce((v_elem->>'updatedAt')::timestamptz, now())
      )
      on conflict do nothing
      returning id into v_midterm_id;

      if v_midterm_id is null then
        -- Resolve the row that actually owns this id, or the other unique key
        -- (semester_id + code), before writing any junction rows.
        select id into v_midterm_id
        from public.midterms
        where id = v_requested_midterm_id;

        if v_midterm_id is null then
          select id into v_midterm_id
          from public.midterms
          where semester_id = v_semester_id and code = v_code
          limit 1;
        end if;
      end if;

      if v_midterm_id is null then
        raise notice
          '0012: no midterm row resolved for id % (semester %, code %); skipping scope writes',
          v_requested_midterm_id, v_semester_id, v_code;
      else
        insert into public.midterm_subjects (midterm_id, subject_id)
        select v_midterm_id, value::uuid
        from jsonb_array_elements_text(coalesce(v_elem->'subjectIds', '[]'::jsonb))
        where exists (select 1 from public.subjects where id = value::uuid)
        on conflict do nothing;

        insert into public.midterm_chapters (midterm_id, chapter_id)
        select v_midterm_id, value::uuid
        from jsonb_array_elements_text(coalesce(v_elem->'chapterIds', '[]'::jsonb))
        where exists (select 1 from public.chapters where id = value::uuid)
        on conflict do nothing;
      end if;
    end loop;

    delete from public.app_settings where key = 'midterms';
  end if;

  return v_result;
end;
$$;

revoke all on function public.import_catalog_bulk(jsonb) from public, anon, authenticated;
grant execute on function public.import_catalog_bulk(jsonb) to service_role;
revoke all on function public.import_catalog_bulk_legacy(jsonb) from public, anon, authenticated, service_role;

-- Delete the existing legacy row left by earlier imports.
delete from public.app_settings where key = 'midterms';

-- Recreate the overview with counts only; no compatibility arrays remain.
-- Replays must not reinstall a JSON-based assignment_count once 0013 created
-- the relational public.quiz_assignments table (0016 reasserts that view).
if to_regclass('public.quiz_assignments') is null then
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
else
  raise notice '0012: relational quiz_assignments present; keeping existing midterm_overview';
end if;

end;
$mig$;
