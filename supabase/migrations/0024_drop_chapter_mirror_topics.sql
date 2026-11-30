-- Drop "chapter mirror" topics on catalog import.
--
-- Generators (the AI prompt in docs/catalog-import-ai-prompt.md, hand-written
-- payloads) sometimes emit, inside a chapter, a topic whose title repeats the
-- chapter title and which carries no questions:
--
--   { "title": "Conversions: Binary",
--     "topics": [ { "title": "Conversions: Binary", "questions": [] } ] }
--
-- The importer created that as a real topic, so the topic list showed an empty
-- duplicate next to the chapter that already covers it. Chapters stay as
-- practice filters; only the redundant, question-less topic is skipped. A
-- same-named topic that does carry questions is still imported, because that
-- is real content.
--
-- 0018 turned the 0015 importer into a wrapper: public.import_catalog_bulk()
-- calls public.import_catalog_bulk_base(), and every chapter/topic/question
-- CTE inside the base function reads the payload it is handed. Normalizing the
-- payload in the wrapper therefore covers all of them (including the question
-- kind update that follows), without rewriting the 700-line base function.
--
-- Replay-safe: functions are replaced, never stacked.

do $mig$
begin
  if to_regclass('public.topics') is null
     or to_regprocedure('public.import_catalog_bulk_base(jsonb)') is null then
    raise notice '0024: catalog importer missing; skipping mirror-topic guard';
    return;
  end if;

  execute $ddl$
    create or replace function public.catalog_payload_without_mirror_topics(payload jsonb)
    returns jsonb
    language sql
    immutable
    set search_path = public
    as $fn$
      select case
        when payload is null or jsonb_typeof(payload) <> 'object' then payload
        when jsonb_typeof(payload->'chapters') is distinct from 'array' then payload
        else jsonb_set(payload, '{chapters}', coalesce((
          select jsonb_agg(
                   jsonb_set(
                     ch.elem,
                     '{topics}',
                     coalesce((
                       select jsonb_agg(tp.elem order by tp.ord)
                         from jsonb_array_elements(
                                case when jsonb_typeof(ch.elem->'topics') = 'array'
                                     then ch.elem->'topics'
                                     else '[]'::jsonb end
                              ) with ordinality as tp(elem, ord)
                        where not (
                          lower(btrim(coalesce(tp.elem->>'title', ''))) =
                            lower(btrim(coalesce(ch.elem->>'title', '')))
                          and case when jsonb_typeof(tp.elem->'questions') = 'array'
                                   then jsonb_array_length(tp.elem->'questions')
                                   else 0 end = 0
                        )
                     ), '[]'::jsonb)
                   )
                   order by ch.ord
                 )
            from jsonb_array_elements(payload->'chapters')
                 with ordinality as ch(elem, ord)
        ), '[]'::jsonb))
      end;
    $fn$
  $ddl$;

  execute $ddl$
  create or replace function public.import_catalog_bulk(payload jsonb)
  returns jsonb
  language plpgsql
  security definer
  set search_path = public
  as $fn$
  declare
    v_result jsonb;
    v_subject_id uuid;
    v_uuid_pattern constant text :=
      '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
  begin
    if payload is null or jsonb_typeof(payload) <> 'object' then
      raise exception 'Payload must be a JSON object';
    end if;

    -- Chapters are kept as filters; topics that only repeat their chapter
    -- title with no questions are removed before anything is written.
    payload := public.catalog_payload_without_mirror_topics(payload);

    -- All legacy + midterm work happens inside the base function; this wrapper
    -- runs in the same statement, so a failure rolls the entire import back.
    v_result := public.import_catalog_bulk_base(payload);
    v_subject_id := nullif(v_result->>'subjectId', '')::uuid;

    if v_subject_id is not null then
      -- Mirror the base importer's topic resolution so we update exactly the
      -- same rows it upserted (natural key: topic_id + md5(trimmed prompt)).
      update public.questions q
         set question_kind = coalesce(nullif(x.kind, ''), 'mcq'),
             expected_answer = nullif(x.entry->>'expectedAnswer', ''),
             answer_hint = nullif(x.entry->>'answerHint', '')
        from (
          with chapters as (
            select c.elem,
                   btrim(coalesce(c.elem->>'title', '')) as title,
                   case when c.elem->>'id' ~ v_uuid_pattern
                        then (c.elem->>'id')::uuid end as explicit_id,
                   c.ord
              from jsonb_array_elements(
                     coalesce(payload->'chapters', '[]'::jsonb)
                   ) with ordinality as c(elem, ord)
          ), chapters_dedup as (
            select distinct on (lower(title)) *
              from chapters
             order by lower(title),
                      case when explicit_id is null then 1 else 0 end, ord
          ), chapter_map as (
            select d.*,
                   coalesce(
                     d.explicit_id,
                     (select c2.id
                        from public.chapters c2
                       where c2.subject_id = v_subject_id
                         and lower(btrim(c2.title)) = lower(d.title)
                       limit 1)
                   ) as chapter_id
              from chapters_dedup d
          ), topics_raw as (
            select m.chapter_id,
                   btrim(coalesce(t.elem->>'title', '')) as title,
                   case when t.elem->>'id' ~ v_uuid_pattern
                        then (t.elem->>'id')::uuid end as explicit_id,
                   t.elem,
                   t.ord
              from chapter_map m
              cross join lateral jsonb_array_elements(
                coalesce(m.elem->'topics', '[]'::jsonb)
              ) with ordinality as t(elem, ord)
          ), topics_dedup as (
            select distinct on (chapter_id, lower(title)) *
              from topics_raw
             order by chapter_id, lower(title),
                      case when explicit_id is null then 1 else 0 end, ord
          ), topics_resolved as (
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
              from topics_dedup d
          ), question_entries as (
            select tr.topic_id,
                   btrim(coalesce(q.elem->>'prompt', '')) as prompt,
                   coalesce(q.elem->>'questionKind', 'mcq') as kind,
                   q.elem as entry,
                   q.ord
              from topics_resolved tr
              cross join lateral jsonb_array_elements(
                coalesce(tr.elem->'questions', '[]'::jsonb)
              ) with ordinality as q(elem, ord)
             where tr.topic_id is not null
          )
          select distinct on (topic_id, md5(prompt))
                 topic_id, prompt, kind, entry, ord
            from question_entries
           order by topic_id, md5(prompt), ord
        ) as x
       where q.topic_id = x.topic_id
         and md5(q.prompt) = md5(x.prompt)
         and q.question_kind is distinct from coalesce(nullif(x.kind, ''), 'mcq');
    end if;

    return v_result;
  end;
  $fn$;
  $ddl$;

  -- Lock down the helper, then reassert the importer's grants (the same rule
  -- migrations 0015 and 0018 used: only service_role may call the importer).
  if to_regrole('anon') is not null then
    execute 'revoke all on function public.catalog_payload_without_mirror_topics(jsonb) from anon';
    execute 'revoke all on function public.import_catalog_bulk(jsonb) from anon';
  end if;
  if to_regrole('authenticated') is not null then
    execute 'revoke all on function public.catalog_payload_without_mirror_topics(jsonb) from authenticated';
    execute 'revoke all on function public.import_catalog_bulk(jsonb) from authenticated';
  end if;
  if to_regrole('service_role') is not null then
    execute 'grant execute on function public.catalog_payload_without_mirror_topics(jsonb) to service_role';
    execute 'grant execute on function public.import_catalog_bulk(jsonb) to service_role';
  else
    raise notice '0024: service_role does not exist; skipping grants';
  end if;
end
$mig$;

notify pgrst, 'reload schema';
