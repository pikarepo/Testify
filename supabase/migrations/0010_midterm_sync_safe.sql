-- The first version of the legacy-sync trigger deleted API-created midterms
-- and overwrote edits whenever an old import wrote its JSON blob. Make it a
-- one-way, non-destructive backfill: insert missing rows only, never delete or
-- update existing rows, and do not expose the trigger function to clients.

do $mig$
begin
  -- This function only makes sense while the uuid[] scope columns exist.
  -- Once 0011 removed them, replaying this file must be a no-op.
  if to_regclass('public.midterms') is not null
     and not exists (
       select 1
       from information_schema.columns
       where table_schema = 'public'
         and table_name = 'midterms'
         and column_name = 'subject_ids'
     ) then
    raise notice 'midterm arrays already removed; skipping 0010';
    return;
  end if;

create or replace function public.sync_midterms_from_settings()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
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

end;
$mig$;
