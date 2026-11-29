-- Harden catalog import idempotency.
--
-- 0014's importer reuses chapters/topics via SELECT + INSERT with no natural
-- unique key, so repeated or concurrent imports can duplicate rows. It also
-- dedupes questions only with a NOT EXISTS inside the same INSERT ... SELECT,
-- which cannot see rows inserted earlier in that same statement.
--
-- This migration:
--   1. Conservatively merges pre-existing duplicate chapters/topics/questions
--      (keeping the lowest position / created_at / id) and remaps FK children,
--      then adds unique expression indexes for the natural keys.
--   2. Replaces public.import_catalog_bulk(jsonb) with a hardened version that
--      dedupes the payload, verifies class/semester consistency, and guards
--      every uuid cast with a CASE expression.
--
-- Replay-safe: all object references live inside do $mig$ blocks and are
-- guarded with to_regclass / to_regprocedure.

do $mig$
begin
  if to_regclass('public.chapters') is null
     or to_regclass('public.topics') is null
     or to_regclass('public.questions') is null then
    raise notice '0015: catalog tables missing; skipping duplicate cleanup';
    return;
  end if;

  -- ── Merge duplicate chapters (subject_id + case-insensitive title) ─────────
  -- The keep row is the earliest by position, then created_at, then id.
  if to_regclass('public.topics') is not null then
    update public.topics t
       set chapter_id = m.keep_id
      from (
        select c.id as dup_id,
               first_value(c.id) over w as keep_id,
               row_number() over w as rn
          from public.chapters c
        window w as (
          partition by c.subject_id, lower(btrim(c.title))
          order by c.position, c.created_at, c.id
        )
      ) m
     where t.chapter_id = m.dup_id
       and m.rn > 1
       and m.dup_id <> m.keep_id;
  end if;

  update public.questions q
     set chapter_id = m.keep_id
    from (
      select c.id as dup_id,
             first_value(c.id) over w as keep_id,
             row_number() over w as rn
        from public.chapters c
      window w as (
        partition by c.subject_id, lower(btrim(c.title))
        order by c.position, c.created_at, c.id
      )
    ) m
   where q.chapter_id = m.dup_id
     and m.rn > 1
     and m.dup_id <> m.keep_id;

  if to_regclass('public.chapter_contents') is not null then
    update public.chapter_contents cc
       set chapter_id = m.keep_id
      from (
        select c.id as dup_id,
               first_value(c.id) over w as keep_id,
               row_number() over w as rn
          from public.chapters c
        window w as (
          partition by c.subject_id, lower(btrim(c.title))
          order by c.position, c.created_at, c.id
        )
      ) m
     where cc.chapter_id = m.dup_id
       and m.rn > 1
       and m.dup_id <> m.keep_id;
  end if;

  if to_regclass('public.quiz_assignments') is not null then
    update public.quiz_assignments qa
       set chapter_id = m.keep_id
      from (
        select c.id as dup_id,
               first_value(c.id) over w as keep_id,
               row_number() over w as rn
          from public.chapters c
        window w as (
          partition by c.subject_id, lower(btrim(c.title))
          order by c.position, c.created_at, c.id
        )
      ) m
     where qa.chapter_id = m.dup_id
       and m.rn > 1
       and m.dup_id <> m.keep_id;
  end if;

  if to_regclass('public.attempts') is not null then
    update public.attempts a
       set chapter_id = m.keep_id
      from (
        select c.id as dup_id,
               first_value(c.id) over w as keep_id,
               row_number() over w as rn
          from public.chapters c
        window w as (
          partition by c.subject_id, lower(btrim(c.title))
          order by c.position, c.created_at, c.id
        )
      ) m
     where a.chapter_id = m.dup_id
       and m.rn > 1
       and m.dup_id <> m.keep_id;
  end if;

  if to_regclass('public.midterm_chapters') is not null then
    -- midterm_chapters has PK (midterm_id, chapter_id): copy first, then delete.
    insert into public.midterm_chapters (midterm_id, chapter_id)
    select distinct mc.midterm_id, m.keep_id
      from public.midterm_chapters mc
      join (
        select c.id as dup_id,
               first_value(c.id) over w as keep_id,
               row_number() over w as rn
          from public.chapters c
        window w as (
          partition by c.subject_id, lower(btrim(c.title))
          order by c.position, c.created_at, c.id
        )
      ) m on m.dup_id = mc.chapter_id
     where m.rn > 1 and m.dup_id <> m.keep_id
    on conflict do nothing;

    delete from public.midterm_chapters mc
     using (
        select c.id as dup_id,
               row_number() over w as rn
          from public.chapters c
        window w as (
          partition by c.subject_id, lower(btrim(c.title))
          order by c.position, c.created_at, c.id
        )
      ) m
     where mc.chapter_id = m.dup_id and m.rn > 1;
  end if;

  delete from public.chapters c
   using (
      select c2.id as dup_id,
             row_number() over w as rn
        from public.chapters c2
      window w as (
        partition by c2.subject_id, lower(btrim(c2.title))
        order by c2.position, c2.created_at, c2.id
      )
    ) m
   where c.id = m.dup_id and m.rn > 1;

  -- ── Merge duplicate topics (chapter_id + case-insensitive title) ───────────
  update public.questions q
     set topic_id = m.keep_id
    from (
      select t.id as dup_id,
             first_value(t.id) over w as keep_id,
             row_number() over w as rn
        from public.topics t
      window w as (
        partition by t.chapter_id, lower(btrim(t.title))
        order by t.position, t.created_at, t.id
      )
    ) m
   where q.topic_id = m.dup_id
     and m.rn > 1
     and m.dup_id <> m.keep_id;

  if to_regclass('public.quiz_assignment_topics') is not null then
    -- quiz_assignment_topics has PK (assignment_id, topic_id).
    insert into public.quiz_assignment_topics (assignment_id, topic_id)
    select distinct qat.assignment_id, m.keep_id
      from public.quiz_assignment_topics qat
      join (
        select t.id as dup_id,
               first_value(t.id) over w as keep_id,
               row_number() over w as rn
          from public.topics t
        window w as (
          partition by t.chapter_id, lower(btrim(t.title))
          order by t.position, t.created_at, t.id
        )
      ) m on m.dup_id = qat.topic_id
     where m.rn > 1 and m.dup_id <> m.keep_id
    on conflict do nothing;

    delete from public.quiz_assignment_topics qat
     using (
        select t.id as dup_id,
               row_number() over w as rn
          from public.topics t
        window w as (
          partition by t.chapter_id, lower(btrim(t.title))
          order by t.position, t.created_at, t.id
        )
      ) m
     where qat.topic_id = m.dup_id and m.rn > 1;
  end if;

  delete from public.topics t
   using (
      select t2.id as dup_id,
             row_number() over w as rn
        from public.topics t2
      window w as (
        partition by t2.chapter_id, lower(btrim(t2.title))
        order by t2.position, t2.created_at, t2.id
      )
    ) m
   where t.id = m.dup_id and m.rn > 1;

  -- ── Merge duplicate questions (topic_id + case-insensitive prompt) ─────────
  if to_regclass('public.question_assets') is not null then
    -- Assets are keyed by question_id; copy to the keeper before the cascade.
    insert into public.question_assets (
      question_id, image_path, image_title, image_mime_type, image_size_bytes,
      pdf_path, pdf_title, pdf_mime_type, pdf_size_bytes,
      created_at, updated_at
    )
    select distinct on (m.keep_id)
           m.keep_id,
           a.image_path, a.image_title, a.image_mime_type, a.image_size_bytes,
           a.pdf_path, a.pdf_title, a.pdf_mime_type, a.pdf_size_bytes,
           a.created_at, a.updated_at
      from public.question_assets a
      join (
        select q.id as dup_id,
               first_value(q.id) over w as keep_id,
               row_number() over w as rn
          from public.questions q
        window w as (
          partition by q.topic_id, md5(q.prompt)
          order by q.position, q.created_at, q.id
        )
      ) m on m.dup_id = a.question_id
     where m.rn > 1 and m.dup_id <> m.keep_id
    order by m.keep_id, a.created_at, a.question_id
    on conflict (question_id) do nothing;
  end if;

  delete from public.questions q
   using (
      select q2.id as dup_id,
             row_number() over w as rn
        from public.questions q2
      window w as (
        partition by q2.topic_id, md5(q2.prompt)
        order by q2.position, q2.created_at, q2.id
      )
    ) m
   where q.id = m.dup_id and m.rn > 1;

  -- ── Natural-key unique indexes ─────────────────────────────────────────────
  if to_regclass('public.chapters') is not null then
    create unique index if not exists chapters_subject_title_key_idx
      on public.chapters (subject_id, lower(btrim(title)));
  end if;

  if to_regclass('public.topics') is not null then
    create unique index if not exists topics_chapter_title_key_idx
      on public.topics (chapter_id, lower(btrim(title)));
  end if;

  -- md5(prompt) keeps the key inside B-tree limits even for long prompts.
  if to_regclass('public.questions') is not null then
    create unique index if not exists questions_subject_topic_prompt_key
      on public.questions (topic_id, md5(prompt));
  end if;
end
$mig$;

-- ── Hardened importer ────────────────────────────────────────────────────────
-- Signature and result keys are unchanged from 0014. Chapter/topic inserts
-- now rely on the unique indexes above (ON CONFLICT DO NOTHING covers both
-- duplicate payload entries and concurrent imports), and every uuid cast is
-- reached only through a CASE guard.

do $mig$
begin
  if to_regclass('public.chapters') is null
     or to_regclass('public.topics') is null
     or to_regclass('public.questions') is null
     or to_regclass('public.semesters') is null
     or to_regclass('public.classes') is null
     or to_regclass('public.subjects') is null then
    raise notice '0015: core catalog tables missing; keeping existing importer';
    return;
  end if;

  execute $ddl$
  create or replace function public.import_catalog_bulk(payload jsonb)
  returns jsonb
  language plpgsql
  security definer
  set search_path = public
  as $fn$
  declare
    v_semester_id uuid;
    v_class_id uuid;
    v_class_semester_id uuid;
    v_subject_id uuid;
    v_midterm_id uuid;
    v_requested_midterm_id uuid;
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

    -- ── Semester ────────────────────────────────────────────────────────────
    if payload ? 'semesterId' and nullif(payload->>'semesterId', '') is not null then
      v_semester_id := case when payload->>'semesterId' ~ v_uuid_pattern
        then (payload->>'semesterId')::uuid end;
      if v_semester_id is null then
        raise exception 'Invalid semesterId %', payload->>'semesterId';
      end if;
      if not exists (select 1 from public.semesters s where s.id = v_semester_id) then
        raise exception 'Semester % not found', v_semester_id;
      end if;
    elsif payload ? 'semester' and jsonb_typeof(payload->'semester') = 'object' then
      if nullif(payload->'semester'->>'id', '') is not null then
        v_semester_id := case when payload->'semester'->>'id' ~ v_uuid_pattern
          then (payload->'semester'->>'id')::uuid end;
        if v_semester_id is null then
          raise exception 'Invalid semester id %', payload->'semester'->>'id';
        end if;
        if not exists (select 1 from public.semesters s where s.id = v_semester_id) then
          raise exception 'Semester % not found', v_semester_id;
        end if;
      else
        select s.id into v_semester_id
          from public.semesters s
         where s.code = payload->'semester'->>'code'
         limit 1;
        if v_semester_id is null then
          insert into public.semesters (code, name, starts_on, ends_on, is_active)
          values (
            payload->'semester'->>'code',
            payload->'semester'->>'name',
            nullif(payload->'semester'->>'startsOn', '')::date,
            nullif(payload->'semester'->>'endsOn', '')::date,
            coalesce((payload->'semester'->>'isActive')::boolean, true)
          )
          returning id into v_semester_id;
          v_semester_created := true;
        end if;
      end if;
    end if;

    -- ── Class (resolved class must agree with the resolved semester) ────────
    if payload ? 'classId' and nullif(payload->>'classId', '') is not null then
      v_class_id := case when payload->>'classId' ~ v_uuid_pattern
        then (payload->>'classId')::uuid end;
      if v_class_id is null then
        raise exception 'Invalid classId %', payload->>'classId';
      end if;
      select c.semester_id into v_class_semester_id
        from public.classes c
       where c.id = v_class_id;
      if not found then
        raise exception 'Class % not found', v_class_id;
      end if;
      if v_semester_id is null then
        v_semester_id := v_class_semester_id;
      elsif v_class_semester_id is distinct from v_semester_id then
        raise exception 'Class % belongs to a different semester', v_class_id;
      end if;
    elsif payload ? 'class' and jsonb_typeof(payload->'class') = 'object' then
      if nullif(payload->'class'->>'id', '') is not null then
        v_class_id := case when payload->'class'->>'id' ~ v_uuid_pattern
          then (payload->'class'->>'id')::uuid end;
        if v_class_id is null then
          raise exception 'Invalid class id %', payload->'class'->>'id';
        end if;
        select c.semester_id into v_class_semester_id
          from public.classes c
         where c.id = v_class_id;
        if not found then
          raise exception 'Class % not found', v_class_id;
        end if;
        if v_semester_id is null then
          v_semester_id := v_class_semester_id;
        elsif v_class_semester_id is distinct from v_semester_id then
          raise exception 'Class % belongs to a different semester', v_class_id;
        end if;
      else
        if v_semester_id is null then
          raise exception 'semesterId or semester is required when creating a class';
        end if;
        -- Scope reuse by semester so an existing same-code class from another
        -- semester is never silently linked into this import.
        select c.id into v_class_id
          from public.classes c
         where c.code = payload->'class'->>'code'
           and c.semester_id = v_semester_id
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

    -- ── Subject ─────────────────────────────────────────────────────────────
    if payload ? 'subjectId' and nullif(payload->>'subjectId', '') is not null then
      v_subject_id := case when payload->>'subjectId' ~ v_uuid_pattern
        then (payload->>'subjectId')::uuid end;
      if v_subject_id is null then
        raise exception 'Invalid subjectId %', payload->>'subjectId';
      end if;
      if not exists (select 1 from public.subjects s where s.id = v_subject_id) then
        raise exception 'Subject % not found', v_subject_id;
      end if;
    elsif payload ? 'subject' and jsonb_typeof(payload->'subject') = 'object' then
      if nullif(payload->'subject'->>'id', '') is not null then
        v_subject_id := case when payload->'subject'->>'id' ~ v_uuid_pattern
          then (payload->'subject'->>'id')::uuid end;
        if v_subject_id is null then
          raise exception 'Invalid subject id %', payload->'subject'->>'id';
        end if;
        if not exists (select 1 from public.subjects s where s.id = v_subject_id) then
          raise exception 'Subject % not found', v_subject_id;
        end if;
      else
        select s.id into v_subject_id
          from public.subjects s
         where s.slug = payload->'subject'->>'slug'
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

    -- ── Chapters / Topics / Questions ───────────────────────────────────────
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

      -- CASE-guarded id check: malformed ids are treated as absent (no cast).
      if exists (
        select 1
          from jsonb_array_elements(payload->'chapters') as ch(elem)
         where nullif(elem->>'id', '') is not null
           and not exists (
             select 1
               from public.chapters c
              where c.id = case when elem->>'id' ~ v_uuid_pattern
                                then (elem->>'id')::uuid end
                and c.subject_id = v_subject_id
           )
      ) then
        raise exception 'Chapter id not found in subject';
      end if;

      -- distinct on collapses duplicate payload titles (case-insensitive),
      -- preferring an explicitly identified entry then the earliest one.
      with ch as (
        select btrim(coalesce(elem->>'title', '')) as title,
               case when elem->>'id' ~ v_uuid_pattern
                    then (elem->>'id')::uuid end as explicit_id,
               coalesce((elem->>'position')::int, 0) as position,
               elem,
               ord
          from jsonb_array_elements(payload->'chapters') with ordinality as x(elem, ord)
      ), ch_dedup as (
        select distinct on (lower(title)) *
          from ch
         order by lower(title), case when explicit_id is null then 1 else 0 end, ord
      ), existing_ch as (
        select c.id, lower(btrim(c.title)) as title_key
          from public.chapters c
         where c.subject_id = v_subject_id
      ), resolved as (
        select d.*, coalesce(d.explicit_id, e.id) as chapter_id
          from ch_dedup d
          left join existing_ch e on e.title_key = lower(d.title)
      )
      select count(*) into v_chapters_reused
        from resolved
       where chapter_id is not null;

      -- Repair drifted metadata on reused chapters; only fields actually
      -- present in the payload are touched, and identity/created_at are kept.
      with ch as (
        select btrim(coalesce(elem->>'title', '')) as title,
               case when elem->>'id' ~ v_uuid_pattern
                    then (elem->>'id')::uuid end as explicit_id,
               elem,
               ord
          from jsonb_array_elements(payload->'chapters') with ordinality as x(elem, ord)
      ), ch_dedup as (
        select distinct on (lower(title)) *
          from ch
         order by lower(title), case when explicit_id is null then 1 else 0 end, ord
      ), existing_ch as (
        select c.id, lower(btrim(c.title)) as title_key
          from public.chapters c
         where c.subject_id = v_subject_id
      ), resolved as (
        select d.*, coalesce(d.explicit_id, e.id) as chapter_id
          from ch_dedup d
          left join existing_ch e on e.title_key = lower(d.title)
      )
      update public.chapters c
         set title = case when resolved.elem ? 'title'
                          then resolved.title else c.title end,
             description = case when resolved.elem ? 'description'
                          then coalesce(resolved.elem->>'description', '')
                          else c.description end,
             position = case when resolved.elem ? 'position'
                          then coalesce((resolved.elem->>'position')::int, 0)
                          else c.position end,
             weight_percent = case when resolved.elem ? 'weightPercent'
                          then coalesce((resolved.elem->>'weightPercent')::numeric, 0)
                          else c.weight_percent end
        from resolved
       where c.id = resolved.chapter_id;

      with ch as (
        select btrim(coalesce(elem->>'title', '')) as title,
               case when elem->>'id' ~ v_uuid_pattern
                    then (elem->>'id')::uuid end as explicit_id,
               coalesce((elem->>'position')::int, 0) as position,
               elem,
               ord
          from jsonb_array_elements(payload->'chapters') with ordinality as x(elem, ord)
      ), ch_dedup as (
        select distinct on (lower(title)) *
          from ch
         order by lower(title), case when explicit_id is null then 1 else 0 end, ord
      ), existing_ch as (
        select c.id, lower(btrim(c.title)) as title_key
          from public.chapters c
         where c.subject_id = v_subject_id
      ), resolved as (
        select d.*, coalesce(d.explicit_id, e.id) as chapter_id
          from ch_dedup d
          left join existing_ch e on e.title_key = lower(d.title)
      )
      insert into public.chapters (id, subject_id, title, description, position, weight_percent)
      select gen_random_uuid(), v_subject_id, title,
             coalesce(elem->>'description', ''),
             position,
             coalesce((elem->>'weightPercent')::numeric, 0)
        from resolved
       where chapter_id is null
      on conflict (subject_id, lower(btrim(title))) do nothing; -- chapters_subject_title_key_idx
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
               case when elem->>'id' ~ v_uuid_pattern
                    then (elem->>'id')::uuid end as explicit_id,
               elem,
               ord
          from jsonb_array_elements(payload->'chapters') with ordinality as x(elem, ord)
      ), ch_dedup as (
        select distinct on (lower(title)) *
          from ch
         order by lower(title), case when explicit_id is null then 1 else 0 end, ord
      ), chapter_map as (
        select d.*,
               coalesce(
                 d.explicit_id,
                 (select c.id
                    from public.chapters c
                   where c.subject_id = v_subject_id
                     and lower(btrim(c.title)) = lower(d.title)
                   limit 1)
               ) as chapter_id
          from ch_dedup d
      ), tp_raw as (
        select m.chapter_id,
               btrim(coalesce(t.elem->>'title', '')) as title,
               case when t.elem->>'id' ~ v_uuid_pattern
                    then (t.elem->>'id')::uuid end as explicit_id,
               coalesce((t.elem->>'position')::int, 0) as position,
               t.elem,
               t.ord
          from chapter_map m
          cross join lateral jsonb_array_elements(
            coalesce(m.elem->'topics', '[]'::jsonb)
          ) with ordinality as t(elem, ord)
      ), tp_dedup as (
        select distinct on (chapter_id, lower(title)) *
          from tp_raw
         order by chapter_id, lower(title),
                  case when explicit_id is null then 1 else 0 end, ord
      ), resolved as (
        select d.*,
               (
                 select t2.id
                   from public.topics t2
                  where t2.chapter_id = d.chapter_id
                    and (t2.id = d.explicit_id
                         or lower(btrim(t2.title)) = lower(d.title))
                  order by case when t2.id = d.explicit_id then 0 else 1 end
                  limit 1
               ) as topic_id
          from tp_dedup d
      )
      select count(*) into v_topics_reused
        from resolved
       where topic_id is not null;

      -- Repair drifted metadata on reused topics (same "only if present" rule).
      with ch as (
        select btrim(coalesce(elem->>'title', '')) as title,
               case when elem->>'id' ~ v_uuid_pattern
                    then (elem->>'id')::uuid end as explicit_id,
               elem,
               ord
          from jsonb_array_elements(payload->'chapters') with ordinality as x(elem, ord)
      ), ch_dedup as (
        select distinct on (lower(title)) *
          from ch
         order by lower(title), case when explicit_id is null then 1 else 0 end, ord
      ), chapter_map as (
        select d.*,
               coalesce(
                 d.explicit_id,
                 (select c.id
                    from public.chapters c
                   where c.subject_id = v_subject_id
                     and lower(btrim(c.title)) = lower(d.title)
                   limit 1)
               ) as chapter_id
          from ch_dedup d
      ), tp_raw as (
        select m.chapter_id,
               btrim(coalesce(t.elem->>'title', '')) as title,
               case when t.elem->>'id' ~ v_uuid_pattern
                    then (t.elem->>'id')::uuid end as explicit_id,
               coalesce((t.elem->>'position')::int, 0) as position,
               t.elem,
               t.ord
          from chapter_map m
          cross join lateral jsonb_array_elements(
            coalesce(m.elem->'topics', '[]'::jsonb)
          ) with ordinality as t(elem, ord)
      ), tp_dedup as (
        select distinct on (chapter_id, lower(title)) *
          from tp_raw
         order by chapter_id, lower(title),
                  case when explicit_id is null then 1 else 0 end, ord
      ), resolved as (
        select d.*,
               (
                 select t2.id
                   from public.topics t2
                  where t2.chapter_id = d.chapter_id
                    and (t2.id = d.explicit_id
                         or lower(btrim(t2.title)) = lower(d.title))
                  order by case when t2.id = d.explicit_id then 0 else 1 end
                  limit 1
               ) as topic_id
          from tp_dedup d
      )
      update public.topics t
         set title = case when resolved.elem ? 'title'
                          then resolved.title else t.title end,
             description = case when resolved.elem ? 'description'
                          then coalesce(resolved.elem->>'description', '')
                          else t.description end,
             position = case when resolved.elem ? 'position'
                          then resolved.position else t.position end,
             weight_percent = case when resolved.elem ? 'weightPercent'
                          then coalesce((resolved.elem->>'weightPercent')::numeric, 0)
                          else t.weight_percent end
        from resolved
       where t.id = resolved.topic_id;

      with ch as (
        select btrim(coalesce(elem->>'title', '')) as title,
               case when elem->>'id' ~ v_uuid_pattern
                    then (elem->>'id')::uuid end as explicit_id,
               elem,
               ord
          from jsonb_array_elements(payload->'chapters') with ordinality as x(elem, ord)
      ), ch_dedup as (
        select distinct on (lower(title)) *
          from ch
         order by lower(title), case when explicit_id is null then 1 else 0 end, ord
      ), chapter_map as (
        select d.*,
               coalesce(
                 d.explicit_id,
                 (select c.id
                    from public.chapters c
                   where c.subject_id = v_subject_id
                     and lower(btrim(c.title)) = lower(d.title)
                   limit 1)
               ) as chapter_id
          from ch_dedup d
      ), tp_raw as (
        select m.chapter_id,
               btrim(coalesce(t.elem->>'title', '')) as title,
               case when t.elem->>'id' ~ v_uuid_pattern
                    then (t.elem->>'id')::uuid end as explicit_id,
               coalesce((t.elem->>'position')::int, 0) as position,
               t.elem,
               t.ord
          from chapter_map m
          cross join lateral jsonb_array_elements(
            coalesce(m.elem->'topics', '[]'::jsonb)
          ) with ordinality as t(elem, ord)
      ), tp_dedup as (
        select distinct on (chapter_id, lower(title)) *
          from tp_raw
         order by chapter_id, lower(title),
                  case when explicit_id is null then 1 else 0 end, ord
      ), resolved as (
        select d.*,
               (
                 select t2.id
                   from public.topics t2
                  where t2.chapter_id = d.chapter_id
                    and (t2.id = d.explicit_id
                         or lower(btrim(t2.title)) = lower(d.title))
                  order by case when t2.id = d.explicit_id then 0 else 1 end
                  limit 1
               ) as topic_id
          from tp_dedup d
      )
      insert into public.topics (id, chapter_id, title, description, position, weight_percent)
      select gen_random_uuid(), chapter_id, title,
             coalesce(elem->>'description', ''),
             position,
             coalesce((elem->>'weightPercent')::numeric, 0)
        from resolved
       where topic_id is null
      on conflict (chapter_id, lower(btrim(title))) do nothing; -- topics_chapter_title_key_idx
      get diagnostics v_topics_created = row_count;

      -- Resolve topic ids again so topics created above are visible, then
      -- collapse duplicate (topic, prompt) payload rows before inserting.
      with ch as (
        select btrim(coalesce(elem->>'title', '')) as title,
               case when elem->>'id' ~ v_uuid_pattern
                    then (elem->>'id')::uuid end as explicit_id,
               elem,
               ord
          from jsonb_array_elements(payload->'chapters') with ordinality as x(elem, ord)
      ), ch_dedup as (
        select distinct on (lower(title)) *
          from ch
         order by lower(title), case when explicit_id is null then 1 else 0 end, ord
      ), chapter_map as (
        select d.*,
               coalesce(
                 d.explicit_id,
                 (select c.id
                    from public.chapters c
                   where c.subject_id = v_subject_id
                     and lower(btrim(c.title)) = lower(d.title)
                   limit 1)
               ) as chapter_id
          from ch_dedup d
      ), tp_raw as (
        select m.chapter_id,
               btrim(coalesce(t.elem->>'title', '')) as title,
               case when t.elem->>'id' ~ v_uuid_pattern
                    then (t.elem->>'id')::uuid end as explicit_id,
               coalesce((t.elem->>'position')::int, 0) as position,
               t.elem,
               t.ord
          from chapter_map m
          cross join lateral jsonb_array_elements(
            coalesce(m.elem->'topics', '[]'::jsonb)
          ) with ordinality as t(elem, ord)
      ), tp_dedup as (
        select distinct on (chapter_id, lower(title)) *
          from tp_raw
         order by chapter_id, lower(title),
                  case when explicit_id is null then 1 else 0 end, ord
      ), topic_resolved as (
        select d.*,
               (
                 select t2.id
                   from public.topics t2
                  where t2.chapter_id = d.chapter_id
                    and (t2.id = d.explicit_id
                         or lower(btrim(t2.title)) = lower(d.title))
                  order by case when t2.id = d.explicit_id then 0 else 1 end
                  limit 1
               ) as topic_id
          from tp_dedup d
      ), questions_raw as (
        select tr.topic_id,
               tr.chapter_id,
               btrim(coalesce(q.elem->>'prompt', '')) as prompt,
               q.elem,
               q.ord
          from topic_resolved tr
          cross join lateral jsonb_array_elements(
            coalesce(tr.elem->'questions', '[]'::jsonb)
          ) with ordinality as q(elem, ord)
         where tr.topic_id is not null
      ), questions_dedup as (
        select distinct on (topic_id, md5(prompt)) *
          from questions_raw
         order by topic_id, md5(prompt), ord
      )
      -- Deterministic upsert on the questions natural key. Re-importing a
      -- corrected question repairs its mutable content instead of leaving the
      -- stale row behind. id / subject_id / chapter_id / topic_id / prompt /
      -- created_at are preserved; only payload-owned fields are updated.
      -- (The questions table exposes concept, difficulty, type, options,
      -- correct_option and position as its mutable content columns.)
      , upserted as (
        insert into public.questions (
          subject_id, chapter_id, topic_id, prompt, concept, difficulty, type,
          options, correct_option, position
        )
        select v_subject_id, q.chapter_id, q.topic_id, q.prompt,
               coalesce(q.elem->>'concept', ''),
               coalesce(nullif(q.elem->>'difficulty', ''), 'moderate'),
               coalesce(nullif(q.elem->>'type', ''), 'conceptual'),
               coalesce(q.elem->'options', '[]'::jsonb),
               coalesce((q.elem->>'correctOption')::int, 0),
               coalesce((q.elem->>'position')::int, 0)
          from questions_dedup q
         where q.prompt <> ''
        on conflict (topic_id, md5(prompt)) do update set
             concept = excluded.concept,
             difficulty = excluded.difficulty,
             type = excluded.type,
             options = excluded.options,
             correct_option = excluded.correct_option,
             position = excluded.position
        returning (xmax = 0) as inserted
      )
      select count(*) filter (where inserted) into v_questions_created
        from upserted;
    end if;

    -- ── Midterm (relational, transactional inside this RPC) ─────────────────
    if payload ? 'midtermId' and nullif(payload->>'midtermId', '') is not null then
      v_requested_midterm_id := case when payload->>'midtermId' ~ v_uuid_pattern
        then (payload->>'midtermId')::uuid end;
      if v_requested_midterm_id is null then
        raise exception 'Invalid midtermId %', payload->>'midtermId';
      end if;
      v_midterm_id := v_requested_midterm_id;
    elsif payload ? 'midterm' and jsonb_typeof(payload->'midterm') = 'object' then
      v_midterm := payload->'midterm';
      if nullif(v_midterm->>'id', '') is not null then
        v_requested_midterm_id := case when v_midterm->>'id' ~ v_uuid_pattern
          then (v_midterm->>'id')::uuid end;
        if v_requested_midterm_id is null then
          raise exception 'Invalid midterm id %', v_midterm->>'id';
        end if;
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
         where m.id = v_requested_midterm_id
           and m.semester_id = v_semester_id;
        v_midterm_reused := v_midterm_id is not null;

        if not v_midterm_reused
           and exists (select 1 from public.midterms m
                        where m.id = v_requested_midterm_id) then
          raise exception 'Midterm % belongs to another semester', v_requested_midterm_id;
        end if;
      else
        select m.id into v_midterm_id
          from public.midterms m
         where m.semester_id = v_semester_id
           and m.code = v_midterm_code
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

        insert into public.midterms (id, semester_id, code, name, position, is_active)
        values (
          v_midterm_id,
          v_semester_id,
          v_midterm_code,
          coalesce(nullif(v_midterm->>'name', ''), 'Midterm 1'),
          coalesce((v_midterm->>'position')::int, 0),
          coalesce((v_midterm->>'isActive')::boolean, true)
        );
        v_midterm_created := true;
      end if;

      -- Merge scope; CASE inside the select keeps malformed ids out of ::uuid.
      select coalesce(array_agg(distinct candidate), '{}'::uuid[])
        into v_subject_ids
        from (
          select v_subject_id as candidate where v_subject_id is not null
          union all
          select case when value.value ~ v_uuid_pattern
                      then value.value::uuid end
            from jsonb_array_elements_text(
              coalesce(v_midterm->'subjectIds', '[]'::jsonb)
            ) as value(value)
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
                 from jsonb_array_elements(
                   coalesce(payload->'chapters', '[]'::jsonb)
                 ) as ch(elem)
                where lower(btrim(coalesce(ch.elem->>'title', ''))) = lower(btrim(c.title))
                   or (case when ch.elem->>'id' ~ v_uuid_pattern
                            then (ch.elem->>'id')::uuid end) = c.id
             )
          union all
          select case when value.value ~ v_uuid_pattern
                      then value.value::uuid end
            from jsonb_array_elements_text(
              coalesce(v_midterm->'chapterIds', '[]'::jsonb)
            ) as value(value)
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
  $fn$;
  $ddl$;

  revoke all on function public.import_catalog_bulk(jsonb) from public, anon, authenticated;
  grant execute on function public.import_catalog_bulk(jsonb) to service_role;
end
$mig$;
