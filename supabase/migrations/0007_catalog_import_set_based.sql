-- Historical importer. Superseded by 0014, which writes midterms directly to
-- relational tables and drops the legacy app_settings JSON path entirely.
--
-- Atomic bulk catalog import. Creates/links semester, class, subject, midterm,
-- chapters, topics and questions in one transaction. Reuses existing rows by
-- id or by natural key within scope for incremental imports.

-- Replay guard: 0015 owns the hardened importer. Replaying this historical
-- function after 0015 would reinstall the app_settings-backed variant, which
-- no longer works once app_settings is dropped.
do $mig$
begin
  if to_regclass('public.questions_subject_topic_prompt_key') is not null then
    raise notice '0007: hardened schema present; skipping legacy import_catalog_bulk';
    return;
  end if;

  execute $ddl$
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
  v_chapter jsonb;
  v_topic jsonb;
  v_question jsonb;
  v_chapter_id uuid;
  v_topic_id uuid;
  v_chapter_title text;
  v_topic_title text;
  v_midterm jsonb;
  v_existing_subject_ids uuid[];
  v_existing_chapter_ids uuid[];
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

    -- Resolve chapters once (including rows just inserted), then insert all
    -- topics in a single statement. No per-row SELECT/INSERT loop.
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

    -- One set-based INSERT for every question, skipping prompts already stored
    -- for the same topic so re-imports are idempotent.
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

  -- ── Midterm (app_settings JSON, transactional inside this RPC) ────────────
  if payload ? 'midtermId' and nullif(payload->>'midtermId','') is not null then
    v_midterm_id := (payload->>'midtermId')::uuid;
  elsif payload ? 'midterm' and jsonb_typeof(payload->'midterm') = 'object' then
    v_midterm := payload->'midterm';
    if nullif(v_midterm->>'id','') is not null then
      v_midterm_id := (v_midterm->>'id')::uuid;
    end if;
  end if;

  if v_midterm_id is not null or v_midterm is not null then
    if v_semester_id is null then
      raise exception 'semesterId or semester is required when importing a midterm';
    end if;
    declare
      v_midterms jsonb;
      v_midterms_arr jsonb;
      v_existing jsonb;
      v_existing_idx int := -1;
      v_i int := 0;
      v_elem jsonb;
      v_code text := coalesce(v_midterm->>'code', 'mid-1');
      v_name text := coalesce(v_midterm->>'name', 'Midterm 1');
      v_position int := coalesce((v_midterm->>'position')::int, 0);
      v_is_active boolean := coalesce((v_midterm->>'isActive')::boolean, true);
      v_subject_ids jsonb;
      v_chapter_ids jsonb;
      v_now text := to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
      v_new_midterm jsonb;
    begin
      select value into v_midterms from public.app_settings where key = 'midterms' for update;
      if v_midterms is null then v_midterms := '{"midterms":[]}'::jsonb; end if;
      v_midterms_arr := coalesce(v_midterms->'midterms', '[]'::jsonb);

      for v_elem in select * from jsonb_array_elements(v_midterms_arr)
      loop
        if (v_midterm_id is not null and v_elem->>'id' = v_midterm_id::text)
           or (v_midterm_id is null and v_elem->>'semesterId' = v_semester_id::text and v_elem->>'code' = v_code) then
          v_existing := v_elem;
          v_existing_idx := v_i;
          exit;
        end if;
        v_i := v_i + 1;
      end loop;

      if v_existing is not null then
        v_midterm_id := (v_existing->>'id')::uuid;
        -- merge subject/chapter ids
        select coalesce(jsonb_agg(distinct x), '[]'::jsonb) into v_subject_ids
        from (
          select value as x from jsonb_array_elements_text(coalesce(v_existing->'subjectIds','[]'::jsonb))
          union
          select v_subject_id::text as x where v_subject_id is not null
          union
          select value as x from jsonb_array_elements_text(coalesce(v_midterm->'subjectIds','[]'::jsonb))
        ) s;
        select coalesce(jsonb_agg(distinct x), '[]'::jsonb) into v_chapter_ids
        from (
          select value as x from jsonb_array_elements_text(coalesce(v_existing->'chapterIds','[]'::jsonb))
          union
          select id::text from public.chapters where subject_id = v_subject_id
          and exists (select 1 from jsonb_array_elements(payload->'chapters') ch where lower(btrim(ch->>'title')) = lower(btrim(chapters.title)) or ch->>'id' = chapters.id::text)
          union
          select value as x from jsonb_array_elements_text(coalesce(v_midterm->'chapterIds','[]'::jsonb))
        ) s;
        v_new_midterm := jsonb_build_object(
          'id', v_existing->>'id',
          'semesterId', v_existing->>'semesterId',
          'code', coalesce(v_midterm->>'code', v_existing->>'code'),
          'name', coalesce(v_midterm->>'name', v_existing->>'name'),
          'position', coalesce((v_midterm->>'position')::int, (v_existing->>'position')::int, 0),
          'isActive', coalesce((v_midterm->>'isActive')::boolean, (v_existing->>'isActive')::boolean, true),
          'subjectIds', v_subject_ids,
          'chapterIds', v_chapter_ids,
          'createdAt', v_existing->>'createdAt',
          'updatedAt', v_now
        );
        v_midterms_arr := (
          select coalesce(jsonb_agg(case when ord-1 = v_existing_idx then v_new_midterm else elem end), '[]'::jsonb)
          from jsonb_array_elements(v_midterms_arr) with ordinality as t(elem, ord)
        );
        v_midterm_reused := true;
      else
        v_midterm_id := coalesce(v_midterm_id, gen_random_uuid());
        select coalesce(jsonb_agg(distinct x), '[]'::jsonb) into v_subject_ids
        from (
          select v_subject_id::text as x where v_subject_id is not null
          union
          select value as x from jsonb_array_elements_text(coalesce(v_midterm->'subjectIds','[]'::jsonb))
        ) s;
        select coalesce(jsonb_agg(distinct x), '[]'::jsonb) into v_chapter_ids
        from (
          select id::text as x from public.chapters where subject_id = v_subject_id
          and exists (select 1 from jsonb_array_elements(payload->'chapters') ch where lower(btrim(ch->>'title')) = lower(btrim(chapters.title)) or ch->>'id' = chapters.id::text)
          union
          select value as x from jsonb_array_elements_text(coalesce(v_midterm->'chapterIds','[]'::jsonb))
        ) s;
        v_new_midterm := jsonb_build_object(
          'id', v_midterm_id::text,
          'semesterId', v_semester_id::text,
          'code', v_code,
          'name', v_name,
          'position', v_position,
          'isActive', v_is_active,
          'subjectIds', coalesce(v_subject_ids,'[]'::jsonb),
          'chapterIds', coalesce(v_chapter_ids,'[]'::jsonb),
          'createdAt', v_now,
          'updatedAt', v_now
        );
        v_midterms_arr := v_midterms_arr || jsonb_build_array(v_new_midterm);
        v_midterm_created := true;
      end if;

      insert into public.app_settings(key, value, updated_at)
      values ('midterms', jsonb_build_object('midterms', v_midterms_arr), now())
      on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at;
    end;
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

  revoke all on function public.import_catalog_bulk(jsonb) from anon, authenticated;
  grant execute on function public.import_catalog_bulk(jsonb) to service_role;
end
$mig$;
