-- Finish removing app_settings as a JSON data store.
-- Run after 0013_relational_settings_tables.sql.
--   1. Security settings become a typed singleton table.
--   2. import_catalog_bulk writes midterms and junctions directly; the legacy
--      importer that still wrote app_settings JSON is dropped.
--   3. app_settings itself is removed.

-- ── Typed security settings ───────────────────────────────────────────────────

create table if not exists public.security_settings (
  id boolean primary key default true check (id),
  allowed_email_domains text[] not null default '{}',
  rate_limit_enabled boolean not null default true,
  rate_limit_window_ms integer not null default 60000
    check (rate_limit_window_ms between 1000 and 3600000),
  rate_limit_max integer not null default 120
    check (rate_limit_max between 1 and 100000),
  rate_limit_ip_max integer not null default 300
    check (rate_limit_ip_max between 1 and 100000),
  rate_limit_overall_max integer not null default 2000
    check (rate_limit_overall_max between 1 and 1000000),
  rate_limit_auth_max integer not null default 30
    check (rate_limit_auth_max between 1 and 100000),
  rate_limit_submit_max integer not null default 10
    check (rate_limit_submit_max between 1 and 100000),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null
);

alter table public.security_settings enable row level security;
grant select, insert, update, delete on public.security_settings to service_role;

do $$
begin
  -- On a fresh database this copies the legacy security row. On a database
  -- where the table was already removed it is safe to re-run this migration.
  if to_regclass('public.app_settings') is not null then
    insert into public.security_settings (
      id,
      allowed_email_domains,
      rate_limit_enabled,
      rate_limit_window_ms,
      rate_limit_max,
      rate_limit_ip_max,
      rate_limit_overall_max,
      rate_limit_auth_max,
      rate_limit_submit_max,
      updated_at,
      updated_by
    )
    select
      true,
      coalesce((
        select array_agg(distinct lower(btrim(domain.value)))
        from jsonb_array_elements_text(
          case when jsonb_typeof(settings.value->'allowedEmailDomains') = 'array'
            then settings.value->'allowedEmailDomains' else '[]'::jsonb end
        ) as domain(value)
        where nullif(btrim(domain.value), '') is not null
      ), '{}'::text[]),
      coalesce((settings.value->'rateLimit'->>'enabled')::boolean, true),
      least(3600000, greatest(1000, coalesce((settings.value->'rateLimit'->>'windowMs')::int, 60000))),
      least(100000, greatest(1, coalesce((settings.value->'rateLimit'->>'max')::int, 120))),
      least(100000, greatest(1, coalesce((settings.value->'rateLimit'->>'ipMax')::int, 300))),
      least(1000000, greatest(1, coalesce((settings.value->'rateLimit'->>'overallMax')::int, 2000))),
      least(100000, greatest(1, coalesce((settings.value->'rateLimit'->>'authMax')::int, 30))),
      least(100000, greatest(1, coalesce((settings.value->'rateLimit'->>'submitMax')::int, 10))),
      coalesce(settings.updated_at, now()),
      settings.updated_by
    from public.app_settings settings
    where settings.key = 'security'
    on conflict (id) do nothing;

    delete from public.app_settings where key = 'security';
  end if;
end;
$$;

-- Ensure a singleton exists even if app_settings was already dropped.
insert into public.security_settings (id) values (true)
on conflict (id) do nothing;

-- ── Bulk importer without the JSON midterm path ──────────────────────────────

-- Replay guard: 0015 owns the hardened importer. Replaying 0014 after 0015
-- would otherwise restore an older importer definition.
do $mig$
begin
  if to_regclass('public.questions_subject_topic_prompt_key') is not null then
    raise notice '0014: hardened schema present; skipping bulk importer replacement';
    return;
  end if;

  execute $ddl$
  drop function if exists public.import_catalog_bulk_legacy(jsonb);

  create or replace function public.import_catalog_bulk(payload jsonb)
  returns jsonb
  language plpgsql
  security definer
  set search_path = public
  as $$
declare
  v_semester_id uuid;
  v_class_id uuid;
  v_subject_id uuid;
  v_midterm_id uuid;
  v_requested_midterm_id uuid;
  v_chapter jsonb;
  v_topic jsonb;
  v_question jsonb;
  v_chapter_id uuid;
  v_topic_id uuid;
  v_chapter_title text;
  v_topic_title text;
  v_midterm jsonb;
  v_midterm_code text;
  v_subject_ids uuid[];
  v_chapter_ids uuid[];
  v_result jsonb;
  v_chapters_created int := 0;
  v_chapters_reused int := 0;
  v_topics_created int := 0;
  v_topics_reused int := 0;
  v_questions_created int := 0;
  v_semester_created boolean := false;
  v_class_created boolean := false;
  v_subject_created boolean := false;
  v_midterm_created boolean := false;
  v_midterm_reused boolean := false;
  v_uuid_pattern constant text :=
    '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
begin
  if payload is null or jsonb_typeof(payload) <> 'object' then
    raise exception 'Payload must be a JSON object';
  end if;

  -- ── Semester ──────────────────────────────────────────────────────────────
  if payload ? 'semesterId' and nullif(payload->>'semesterId','') is not null then
    v_semester_id := (payload->>'semesterId')::uuid;
    if not exists (select 1 from public.semesters where id = v_semester_id) then
      raise exception 'Semester % not found', v_semester_id;
    end if;
  elsif payload ? 'semester' and jsonb_typeof(payload->'semester') = 'object' then
    if nullif(payload->'semester'->>'id','') is not null then
      v_semester_id := (payload->'semester'->>'id')::uuid;
      if not exists (select 1 from public.semesters where id = v_semester_id) then
        raise exception 'Semester % not found', v_semester_id;
      end if;
    else
      select id into v_semester_id
      from public.semesters
      where code = payload->'semester'->>'code'
      limit 1;
      if v_semester_id is null then
        insert into public.semesters (code, name, starts_on, ends_on, is_active)
        values (
          payload->'semester'->>'code',
          payload->'semester'->>'name',
          nullif(payload->'semester'->>'startsOn','')::date,
          nullif(payload->'semester'->>'endsOn','')::date,
          coalesce((payload->'semester'->>'isActive')::boolean, true)
        )
        returning id into v_semester_id;
        v_semester_created := true;
      end if;
    end if;
  end if;

  -- ── Class ─────────────────────────────────────────────────────────────────
  if payload ? 'classId' and nullif(payload->>'classId','') is not null then
    v_class_id := (payload->>'classId')::uuid;
    if not exists (select 1 from public.classes where id = v_class_id) then
      raise exception 'Class % not found', v_class_id;
    end if;
    if v_semester_id is null then
      select semester_id into v_semester_id from public.classes where id = v_class_id;
    end if;
  elsif payload ? 'class' and jsonb_typeof(payload->'class') = 'object' then
    if nullif(payload->'class'->>'id','') is not null then
      v_class_id := (payload->'class'->>'id')::uuid;
      if not exists (select 1 from public.classes where id = v_class_id) then
        raise exception 'Class % not found', v_class_id;
      end if;
      if v_semester_id is null then
        select semester_id into v_semester_id from public.classes where id = v_class_id;
      end if;
    else
      if v_semester_id is null then
        raise exception 'semesterId or semester is required when creating a class';
      end if;
      select id into v_class_id
      from public.classes
      where code = payload->'class'->>'code'
      limit 1;
      if v_class_id is null then
        insert into public.classes (code, name, semester_id, is_active)
        values (
          payload->'class'->>'code',
          payload->'class'->>'name',
          v_semester_id,
          coalesce((payload->'class'->>'isActive')::boolean, true)
        )
        returning id into v_class_id;
        v_class_created := true;
      end if;
    end if;
  end if;

  -- ── Subject ───────────────────────────────────────────────────────────────
  if payload ? 'subjectId' and nullif(payload->>'subjectId','') is not null then
    v_subject_id := (payload->>'subjectId')::uuid;
    if not exists (select 1 from public.subjects where id = v_subject_id) then
      raise exception 'Subject % not found', v_subject_id;
    end if;
  elsif payload ? 'subject' and jsonb_typeof(payload->'subject') = 'object' then
    if nullif(payload->'subject'->>'id','') is not null then
      v_subject_id := (payload->'subject'->>'id')::uuid;
      if not exists (select 1 from public.subjects where id = v_subject_id) then
        raise exception 'Subject % not found', v_subject_id;
      end if;
    else
      select id into v_subject_id
      from public.subjects
      where slug = payload->'subject'->>'slug'
      limit 1;
      if v_subject_id is null then
        insert into public.subjects (slug, name, description, is_active)
        values (
          payload->'subject'->>'slug',
          payload->'subject'->>'name',
          coalesce(payload->'subject'->>'description', ''),
          coalesce((payload->'subject'->>'isActive')::boolean, true)
        )
        returning id into v_subject_id;
        v_subject_created := true;
      end if;
    end if;
  else
    raise exception 'subjectId or subject is required';
  end if;

  if v_class_id is not null then
    insert into public.class_subjects (class_id, subject_id)
    values (v_class_id, v_subject_id)
    on conflict do nothing;
  end if;

  -- ── Chapters / Topics / Questions (set-based) ─────────────────────────────
  if payload ? 'chapters' then
    if jsonb_typeof(payload->'chapters') <> 'array' then
      raise exception 'chapters must be an array';
    end if;

    if exists (
      select 1
      from jsonb_array_elements(payload->'chapters') as ch(elem)
      where btrim(coalesce(elem->>'title', '')) = ''
    ) then
      raise exception 'Each chapter requires a title';
    end if;

    if exists (
      select 1
      from jsonb_array_elements(payload->'chapters') as ch(elem)
      where nullif(elem->>'id', '') is not null
        and not exists (
          select 1 from public.chapters c
          where c.id = (elem->>'id')::uuid and c.subject_id = v_subject_id
        )
    ) then
      raise exception 'Chapter id not found in subject';
    end if;

    with ch as (
      select btrim(coalesce(elem->>'title', '')) as title,
             nullif(elem->>'id', '')::uuid as explicit_id,
             elem
      from jsonb_array_elements(payload->'chapters')
    ), existing_ch as (
      select c.id, lower(btrim(c.title)) as title_key
      from public.chapters c
      where c.subject_id = v_subject_id
    ), resolved as (
      select ch.*, coalesce(ch.explicit_id, existing_ch.id) as chapter_id
      from ch
      left join existing_ch on existing_ch.title_key = lower(ch.title)
    )
    select count(*) into v_chapters_reused
    from resolved where chapter_id is not null;

    with ch as (
      select btrim(coalesce(elem->>'title', '')) as title,
             nullif(elem->>'id', '')::uuid as explicit_id,
             elem
      from jsonb_array_elements(payload->'chapters')
    ), existing_ch as (
      select c.id, lower(btrim(c.title)) as title_key
      from public.chapters c
      where c.subject_id = v_subject_id
    ), resolved as (
      select ch.*, coalesce(ch.explicit_id, existing_ch.id) as chapter_id
      from ch
      left join existing_ch on existing_ch.title_key = lower(ch.title)
    )
    insert into public.chapters (id, subject_id, title, description, position, weight_percent)
    select coalesce(explicit_id, gen_random_uuid()), v_subject_id, title,
           coalesce(elem->>'description', ''),
           coalesce((elem->>'position')::int, 0),
           coalesce((elem->>'weightPercent')::numeric, 0)
    from resolved
    where chapter_id is null;
    get diagnostics v_chapters_created = row_count;

    if exists (
      select 1
      from jsonb_array_elements(payload->'chapters') as ch(elem),
           jsonb_array_elements(coalesce(elem->'topics', '[]'::jsonb)) as tp(topic)
      where btrim(coalesce(topic->>'title', '')) = ''
    ) then
      raise exception 'Each topic requires a title';
    end if;

    with ch as (
      select btrim(coalesce(elem->>'title', '')) as title,
             nullif(elem->>'id', '')::uuid as explicit_id,
             elem
      from jsonb_array_elements(payload->'chapters')
    ), chapter_map as (
      select c.id, lower(btrim(c.title)) as title_key
      from public.chapters c
      join ch on c.subject_id = v_subject_id
             and (c.id = ch.explicit_id or lower(btrim(c.title)) = lower(ch.title))
    ), tp as (
      select chapter_map.id as chapter_id,
             btrim(coalesce(topic->>'title', '')) as title,
             nullif(topic->>'id', '')::uuid as explicit_id,
             topic
      from chapter_map
      join ch on lower(btrim(ch.title)) = chapter_map.title_key
             or ch.explicit_id = chapter_map.id
      cross join lateral jsonb_array_elements(coalesce(ch.elem->'topics', '[]'::jsonb)) as t(topic)
    ), existing_topic as (
      select t.id, t.chapter_id, lower(btrim(t.title)) as title_key
      from public.topics t
    )
    select count(*) into v_topics_reused
    from tp left join existing_topic e
      on e.chapter_id = tp.chapter_id and e.title_key = lower(tp.title)
    where tp.explicit_id is not null or e.id is not null;

    with ch as (
      select btrim(coalesce(elem->>'title', '')) as title,
             nullif(elem->>'id', '')::uuid as explicit_id,
             elem
      from jsonb_array_elements(payload->'chapters')
    ), chapter_map as (
      select c.id, lower(btrim(c.title)) as title_key
      from public.chapters c
      join ch on c.subject_id = v_subject_id
             and (c.id = ch.explicit_id or lower(btrim(c.title)) = lower(ch.title))
    ), tp as (
      select chapter_map.id as chapter_id,
             btrim(coalesce(topic->>'title', '')) as title,
             nullif(topic->>'id', '')::uuid as explicit_id,
             topic
      from chapter_map
      join ch on lower(btrim(ch.title)) = chapter_map.title_key
             or ch.explicit_id = chapter_map.id
      cross join lateral jsonb_array_elements(coalesce(ch.elem->'topics', '[]'::jsonb)) as t(topic)
    ), existing_topic as (
      select t.id, t.chapter_id, lower(btrim(t.title)) as title_key
      from public.topics t
    ), resolved as (
      select tp.*, coalesce(tp.explicit_id, existing_topic.id) as topic_id
      from tp left join existing_topic
        on existing_topic.chapter_id = tp.chapter_id
       and existing_topic.title_key = lower(tp.title)
    )
    insert into public.topics (id, chapter_id, title, description, position, weight_percent)
    select coalesce(explicit_id, gen_random_uuid()), chapter_id, title,
           coalesce(topic->>'description', ''),
           coalesce((topic->>'position')::int, 0),
           coalesce((topic->>'weightPercent')::numeric, 0)
    from resolved
    where topic_id is null;
    get diagnostics v_topics_created = row_count;

    with ch as (
      select btrim(coalesce(elem->>'title', '')) as title,
             nullif(elem->>'id', '')::uuid as explicit_id,
             elem
      from jsonb_array_elements(payload->'chapters')
    ), chapter_map as (
      select c.id, lower(btrim(c.title)) as title_key
      from public.chapters c
      join ch on c.subject_id = v_subject_id
             and (c.id = ch.explicit_id or lower(btrim(c.title)) = lower(ch.title))
    ), tp as (
      select chapter_map.id as chapter_id,
             btrim(coalesce(topic->>'title', '')) as title,
             nullif(topic->>'id', '')::uuid as explicit_id,
             topic
      from chapter_map
      join ch on lower(btrim(ch.title)) = chapter_map.title_key
             or ch.explicit_id = chapter_map.id
      cross join lateral jsonb_array_elements(coalesce(ch.elem->'topics', '[]'::jsonb)) as t(topic)
    ), topic_map as (
      select t.id, lower(btrim(t.title)) as title_key
      from public.topics t
      join tp on t.chapter_id = tp.chapter_id
             and (t.id = tp.explicit_id or lower(btrim(t.title)) = lower(tp.title))
    ), questions as (
      select topic_map.id as topic_id,
             btrim(coalesce(q.elem->>'prompt', '')) as prompt,
             q.elem
      from tp
      join topic_map on lower(btrim(tp.title)) = topic_map.title_key
                     or tp.explicit_id = topic_map.id
      cross join lateral jsonb_array_elements(coalesce(tp.topic->'questions', '[]'::jsonb)) as q(elem)
    )
    insert into public.questions (
      subject_id, chapter_id, topic_id, prompt, concept, difficulty, type,
      options, correct_option, position
    )
    select v_subject_id, t.chapter_id, q.topic_id, q.prompt,
           coalesce(q.elem->>'concept', ''),
           coalesce(nullif(q.elem->>'difficulty', ''), 'moderate'),
           coalesce(nullif(q.elem->>'type', ''), 'conceptual'),
           coalesce(q.elem->'options', '[]'::jsonb),
           coalesce((q.elem->>'correctOption')::int, 0),
           coalesce((q.elem->>'position')::int, 0)
    from questions q
    join public.topics t on t.id = q.topic_id
    where q.prompt <> ''
      and not exists (
        select 1 from public.questions existing
        where existing.topic_id = q.topic_id and existing.prompt = q.prompt
      );
    get diagnostics v_questions_created = row_count;
  end if;

  -- ── Midterm (relational, transactional inside this RPC) ───────────────────
  if payload ? 'midtermId' and nullif(payload->>'midtermId', '') is not null then
    v_requested_midterm_id := (payload->>'midtermId')::uuid;
    v_midterm_id := v_requested_midterm_id;
  elsif payload ? 'midterm' and jsonb_typeof(payload->'midterm') = 'object' then
    v_midterm := payload->'midterm';
    if nullif(v_midterm->>'id', '') is not null then
      v_requested_midterm_id := (v_midterm->>'id')::uuid;
      v_midterm_id := v_requested_midterm_id;
    end if;
  end if;

  if v_midterm_id is not null or v_midterm is not null then
    if v_semester_id is null then
      raise exception 'semesterId or semester is required when importing a midterm';
    end if;

    v_midterm := coalesce(v_midterm, '{}'::jsonb);
    v_midterm_code := coalesce(nullif(v_midterm->>'code', ''), 'mid-1');

    if v_requested_midterm_id is not null then
      select m.id into v_midterm_id
      from public.midterms m
      where m.id = v_requested_midterm_id and m.semester_id = v_semester_id;
      v_midterm_reused := v_midterm_id is not null;

      if not v_midterm_reused
         and exists (select 1 from public.midterms m where m.id = v_requested_midterm_id) then
        raise exception 'Midterm % belongs to another semester', v_requested_midterm_id;
      end if;
    else
      select m.id into v_midterm_id
      from public.midterms m
      where m.semester_id = v_semester_id and m.code = v_midterm_code
      order by m.position, m.created_at
      limit 1;
      v_midterm_reused := v_midterm_id is not null;
    end if;

    if v_midterm_reused then
      update public.midterms m
         set code = case
               when nullif(v_midterm->>'code', '') is not null
                and not exists (
                  select 1 from public.midterms other
                  where other.semester_id = v_semester_id
                    and other.code = nullif(v_midterm->>'code', '')
                    and other.id <> m.id
                )
               then nullif(v_midterm->>'code', '') else m.code end,
             name = coalesce(nullif(v_midterm->>'name', ''), m.name),
             position = coalesce((v_midterm->>'position')::int, m.position),
             is_active = coalesce((v_midterm->>'isActive')::boolean, m.is_active),
             updated_at = now()
       where m.id = v_midterm_id;
    else
      v_midterm_id := coalesce(v_midterm_id, v_requested_midterm_id, gen_random_uuid());
      if exists (
        select 1 from public.midterms m
        where m.semester_id = v_semester_id and m.code = v_midterm_code
      ) then
        v_midterm_code := v_midterm_code || '-' || substr(replace(v_midterm_id::text, '-', ''), 1, 8);
      end if;

      insert into public.midterms (
        id, semester_id, code, name, position, is_active
      ) values (
        v_midterm_id,
        v_semester_id,
        v_midterm_code,
        coalesce(nullif(v_midterm->>'name', ''), 'Midterm 1'),
        coalesce((v_midterm->>'position')::int, 0),
        coalesce((v_midterm->>'isActive')::boolean, true)
      );
      v_midterm_created := true;
    end if;

    -- Merge scope without discarding admin edits made through the API.
    select coalesce(array_agg(distinct candidate), '{}'::uuid[])
      into v_subject_ids
    from (
      select v_subject_id as candidate where v_subject_id is not null
      union all
      select (value.value)::uuid
      from jsonb_array_elements_text(coalesce(v_midterm->'subjectIds', '[]'::jsonb)) as value(value)
      where value.value ~ v_uuid_pattern
      union all
      select ms.subject_id
      from public.midterm_subjects ms
      where ms.midterm_id = v_midterm_id
    ) s
    where s.candidate is not null
      and exists (select 1 from public.subjects sub where sub.id = s.candidate);

    select coalesce(array_agg(distinct candidate), '{}'::uuid[])
      into v_chapter_ids
    from (
      select c.id as candidate
      from public.chapters c
      where c.subject_id = v_subject_id
        and exists (
          select 1
          from jsonb_array_elements(coalesce(payload->'chapters', '[]'::jsonb)) as ch(elem)
          where lower(btrim(coalesce(ch.elem->>'title', ''))) = lower(btrim(c.title))
             or (ch.elem->>'id' ~ v_uuid_pattern and (ch.elem->>'id')::uuid = c.id)
        )
      union all
      select (value.value)::uuid
      from jsonb_array_elements_text(coalesce(v_midterm->'chapterIds', '[]'::jsonb)) as value(value)
      where value.value ~ v_uuid_pattern
      union all
      select mc.chapter_id
      from public.midterm_chapters mc
      where mc.midterm_id = v_midterm_id
    ) s
    where s.candidate is not null
      and exists (select 1 from public.chapters ch where ch.id = s.candidate);

    insert into public.midterm_subjects (midterm_id, subject_id)
    select v_midterm_id, s.candidate
    from unnest(v_subject_ids) as s(candidate)
    on conflict do nothing;

    insert into public.midterm_chapters (midterm_id, chapter_id)
    select v_midterm_id, s.candidate
    from unnest(v_chapter_ids) as s(candidate)
    on conflict do nothing;
  end if;

  v_result := jsonb_build_object(
    'semesterId', v_semester_id,
    'classId', v_class_id,
    'subjectId', v_subject_id,
    'midtermId', v_midterm_id,
    'semesterCreated', v_semester_created,
    'classCreated', v_class_created,
    'subjectCreated', v_subject_created,
    'midtermCreated', v_midterm_created,
    'midtermReused', v_midterm_reused,
    'chaptersCreated', v_chapters_created,
    'chaptersReused', v_chapters_reused,
    'topicsCreated', v_topics_created,
    'topicsReused', v_topics_reused,
    'questionsCreated', v_questions_created
  );
  return v_result;
end;
$$;
  $ddl$;

  revoke all on function public.import_catalog_bulk(jsonb) from public, anon, authenticated;
  grant execute on function public.import_catalog_bulk(jsonb) to service_role;
end
$mig$;

-- No application code reads app_settings any more; the remaining table would
-- only preserve orphaned JSON that can drift from the relational tables.
-- Keep it on partial databases until every relational replacement exists
-- (same guard as 0016).
do $mig$
begin
  if to_regclass('public.app_settings') is null then
    return;
  end if;

  if to_regclass('public.midterms') is not null
     and to_regclass('public.blocked_users') is not null
     and to_regclass('public.quiz_assignments') is not null
     and to_regclass('public.question_assets') is not null
     and to_regclass('public.security_settings') is not null then
    drop table if exists public.app_settings;
  else
    raise notice
      '0014: app_settings retained because one or more relational replacements are missing';
  end if;
end
$mig$;
