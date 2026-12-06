-- Phase 4 schema baseline: replay of supabase/migrations 0001-0029 on plain
-- Postgres 16 with a local-only Supabase shim (auth.users, storage.buckets,
-- anon/authenticated/service_role). Generated 2026-12-06T18:35:17Z.
-- This is not a live Supabase dump; see migration/15-execution-report.md.

--
-- PostgreSQL database dump
--

\restrict UteeNvJDIeT1gd0mOSypKvAEcFxiw1ItT6ufapGMWu2nf7uT7vhIzquSTWifoKF

-- Dumped from database version 16.15 (Ubuntu 16.15-0ubuntu0.24.04.1)
-- Dumped by pg_dump version 16.15 (Ubuntu 16.15-0ubuntu0.24.04.1)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: public; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA public;


--
-- Name: SCHEMA public; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON SCHEMA public IS 'standard public schema';


--
-- Name: attempt_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.attempt_status AS ENUM (
    'in_progress',
    'submitted'
);


--
-- Name: user_role; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.user_role AS ENUM (
    'student',
    'admin'
);


--
-- Name: catalog_normalize_payload_text(jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.catalog_normalize_payload_text(node jsonb) RETURNS jsonb
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare
  result jsonb;
  key text;
  value jsonb;
begin
  if node is null then
    return null;
  end if;

  case jsonb_typeof(node)
    when 'object' then
      result := node;
      for key, value in select e.key, e.value from jsonb_each(node) as e loop
        if key in ('title', 'name', 'prompt') and jsonb_typeof(value) = 'string' then
          result := jsonb_set(
            result,
            array[key],
            to_jsonb(public.catalog_title_normalized(value #>> '{}'))
          );
        else
          result := jsonb_set(result, array[key], public.catalog_normalize_payload_text(value));
        end if;
      end loop;
      return result;
    when 'array' then
      select coalesce(
               jsonb_agg(public.catalog_normalize_payload_text(elem) order by ord),
               '[]'::jsonb
             )
        into result
        from jsonb_array_elements(node) with ordinality as t(elem, ord);
      return result;
    else
      return node;
  end case;
end
$$;


--
-- Name: catalog_payload_without_mirror_topics(jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.catalog_payload_without_mirror_topics(payload jsonb) RETURNS jsonb
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  with input as (
    select public.catalog_normalize_payload_text(payload) as p
  )
  select case
    when p is null or jsonb_typeof(p) <> 'object' then p
    when jsonb_typeof(p->'chapters') is distinct from 'array' then p
    else jsonb_set(p, '{chapters}', coalesce((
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
                      public.catalog_title_key(tp.elem->>'title') =
                        public.catalog_title_key(ch.elem->>'title')
                      and case when jsonb_typeof(tp.elem->'questions') = 'array'
                               then jsonb_array_length(tp.elem->'questions')
                               else 0 end = 0
                    )
                 ), '[]'::jsonb)
               )
               order by ch.ord
             )
        from jsonb_array_elements(p->'chapters') with ordinality as ch(elem, ord)
      ), '[]'::jsonb))
  end
  from input
$$;


--
-- Name: catalog_question_counts(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.catalog_question_counts(p_subject_id uuid) RETURNS TABLE(topic_id uuid, question_count bigint)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select q.topic_id, count(*)::bigint as question_count
  from public.questions q
  where q.subject_id = p_subject_id
  group by q.topic_id;
$$;


--
-- Name: catalog_question_stats(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.catalog_question_stats(p_subject_id uuid) RETURNS TABLE(topic_id uuid, difficulty text, type text, question_kind text, question_count bigint)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
    select q.topic_id, q.difficulty, q.type, q.question_kind, count(*)::bigint as question_count
      from public.questions q
     where q.subject_id = p_subject_id
     group by q.topic_id, q.difficulty, q.type, q.question_kind;
  $$;


--
-- Name: catalog_text_nfc(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.catalog_text_nfc(value text) RETURNS text
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    AS $$ select pg_catalog.normalize(value) $$;


--
-- Name: catalog_title_key(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.catalog_title_key(value text) RETURNS text
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select lower(public.catalog_title_normalized(value))
$$;


--
-- Name: catalog_title_normalized(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.catalog_title_normalized(value text) RETURNS text
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select case
    when value is null then ''
    else btrim(
      regexp_replace(
        public.catalog_text_nfc(
          translate(
            value,
            E'\u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000',
            repeat(' ', 18)
          )
        ),
        '\s+', ' ', 'g'
      )
    )
  end
$$;


--
-- Name: class_enrollment_code_before_write(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.class_enrollment_code_before_write() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
begin
  new.code := upper(btrim(new.code));
  new.code_normalized := public.normalize_enrollment_code(new.code);
  if char_length(new.code_normalized) < 6 then
    raise exception 'Enrollment codes must contain at least 6 letters or digits.'
      using errcode = '23514';
  end if;
  return new;
end;
$$;


--
-- Name: consume_class_enrollment_code(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.consume_class_enrollment_code(p_id uuid) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  updated integer;
begin
  update public.class_enrollment_codes
     set use_count = use_count + 1,
         last_used_at = now()
   where id = p_id
     and is_active
     and (expires_at is null or expires_at > now())
     and (max_uses is null or use_count < max_uses);
  get diagnostics updated = row_count;
  return updated > 0;
end;
$$;


--
-- Name: handle_new_user(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.handle_new_user() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;


--
-- Name: import_catalog_bulk(jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.import_catalog_bulk(payload jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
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
  $_$;


--
-- Name: import_catalog_bulk_base(jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.import_catalog_bulk_base(payload jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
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
  $_$;


--
-- Name: normalize_enrollment_code(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.normalize_enrollment_code(value text) RETURNS text
    LANGUAGE sql IMMUTABLE
    AS $$
  select upper(regexp_replace(coalesce(value, ''), '[^A-Za-z0-9]', '', 'g'));
$$;


--
-- Name: submit_attempt(uuid, uuid, timestamp with time zone, integer, integer, integer, numeric, numeric, integer, jsonb, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.submit_attempt(p_attempt_id uuid, p_student_id uuid, p_submitted_at timestamp with time zone, p_correct integer, p_wrong integer, p_unanswered integer, p_score numeric, p_percentage numeric, p_duration integer, p_responses jsonb, p_pending_review integer DEFAULT 0) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
  declare
    v_updated integer;
    v_uuid_pattern constant text :=
      '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
  begin
    update public.attempts
       set status = 'submitted',
           correct_count = p_correct,
           wrong_count = p_wrong,
           unanswered_count = p_unanswered,
           score = p_score,
           percentage = p_percentage,
           duration_seconds = p_duration,
           submitted_at = p_submitted_at,
           draft_answers = '[]'::jsonb,
           pending_review_count = coalesce(p_pending_review, 0)
     where id = p_attempt_id
       and student_id = p_student_id
       and status = 'in_progress'
       and voided_at is null;

    get diagnostics v_updated = row_count;
    if v_updated = 0 then
      raise exception 'ATTEMPT_NOT_SUBMITTABLE' using errcode = 'P0001';
    end if;

    -- subject_id / midterm_id are validated before the uuid cast so a stale or
    -- malformed id in a payload cannot fail the whole submission via the FK.
    insert into public.attempt_responses (
      attempt_id, student_id, question_id, category_id, concept, difficulty,
      prompt, options, selected_option, correct_option, is_correct,
      time_spent_seconds, position, submitted_at,
      question_kind, answer_text, expected_answer, grading_status, awarded_marks, feedback,
      subject_id, midterm_id
    )
    select
      p_attempt_id, p_student_id, r.question_id, r.category_id, r.concept, r.difficulty,
      r.prompt, r.options, r.selected_option, nullif(r.correct_option, -1), r.is_correct,
      coalesce(r.time_spent_seconds, 0), r.position, p_submitted_at,
      coalesce(nullif(r.question_kind, ''), 'mcq'),
      r.answer_text,
      r.expected_answer,
      coalesce(nullif(r.grading_status, ''), 'graded'),
      r.awarded_marks,
      r.feedback,
      case
        when r.subject_id ~ v_uuid_pattern
         and exists (select 1 from public.subjects s where s.id = r.subject_id::uuid)
        then r.subject_id::uuid
      end,
      case
        when r.midterm_id ~ v_uuid_pattern
         and exists (select 1 from public.midterms m where m.id = r.midterm_id::uuid)
        then r.midterm_id::uuid
      end
    from jsonb_to_recordset(p_responses) as r(
      question_id text, category_id text, concept text, difficulty text, prompt text,
      options jsonb, selected_option integer, correct_option integer, is_correct boolean,
      time_spent_seconds integer, position integer,
      question_kind text, answer_text text, expected_answer text, grading_status text, awarded_marks numeric,
      feedback text, subject_id text, midterm_id text
    )
    on conflict (attempt_id, question_id) do nothing;
  end;
  $_$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: account; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.account (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    "accountId" text NOT NULL,
    "providerId" text NOT NULL,
    "userId" uuid NOT NULL,
    "accessToken" text,
    "refreshToken" text,
    "idToken" text,
    "accessTokenExpiresAt" timestamp with time zone,
    "refreshTokenExpiresAt" timestamp with time zone,
    scope text,
    password text,
    "createdAt" timestamp with time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: attempt_responses; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.attempt_responses (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    attempt_id uuid NOT NULL,
    student_id uuid NOT NULL,
    question_id text NOT NULL,
    category_id text NOT NULL,
    concept text NOT NULL,
    difficulty text NOT NULL,
    prompt text NOT NULL,
    options jsonb NOT NULL,
    selected_option integer,
    correct_option integer,
    is_correct boolean DEFAULT false NOT NULL,
    time_spent_seconds integer DEFAULT 0 NOT NULL,
    "position" integer NOT NULL,
    submitted_at timestamp with time zone DEFAULT now() NOT NULL,
    question_kind text DEFAULT 'mcq'::text NOT NULL,
    answer_text text,
    expected_answer text,
    grading_status text DEFAULT 'graded'::text NOT NULL,
    awarded_marks numeric(6,2),
    feedback text,
    subject_id uuid,
    midterm_id uuid,
    CONSTRAINT attempt_responses_correct_option_check CHECK (((correct_option IS NULL) OR ((correct_option >= 0) AND (correct_option <= 3)))),
    CONSTRAINT attempt_responses_difficulty_check CHECK ((difficulty = ANY (ARRAY['easy'::text, 'moderate'::text, 'difficult'::text]))),
    CONSTRAINT attempt_responses_grading_status_check CHECK ((grading_status = ANY (ARRAY['graded'::text, 'pending_review'::text]))),
    CONSTRAINT attempt_responses_question_kind_check CHECK ((question_kind = ANY (ARRAY['mcq'::text, 'short_answer'::text, 'long_answer'::text]))),
    CONSTRAINT attempt_responses_selected_option_check CHECK (((selected_option >= 0) AND (selected_option <= 3)))
);


--
-- Name: attempts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.attempts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    student_id uuid NOT NULL,
    status public.attempt_status DEFAULT 'in_progress'::public.attempt_status NOT NULL,
    mode text DEFAULT 'graded'::text NOT NULL,
    questions jsonb NOT NULL,
    question_count integer NOT NULL,
    correct_count integer DEFAULT 0 NOT NULL,
    wrong_count integer DEFAULT 0 NOT NULL,
    unanswered_count integer DEFAULT 0 NOT NULL,
    score numeric(6,2) DEFAULT 0 NOT NULL,
    percentage numeric(5,2) DEFAULT 0 NOT NULL,
    duration_seconds integer DEFAULT 0 NOT NULL,
    started_at timestamp with time zone DEFAULT now() NOT NULL,
    submitted_at timestamp with time zone,
    expires_at timestamp with time zone,
    draft_answers jsonb DEFAULT '[]'::jsonb NOT NULL,
    voided_at timestamp with time zone,
    void_reason text,
    extended_seconds integer DEFAULT 0 NOT NULL,
    subject_id uuid,
    chapter_id uuid,
    midterm_id uuid,
    assignment_id uuid,
    pending_review_count integer DEFAULT 0 NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT attempts_submitted_has_time CHECK (((status <> 'submitted'::public.attempt_status) OR (submitted_at IS NOT NULL)))
);


--
-- Name: blocked_users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.blocked_users (
    user_id uuid NOT NULL,
    reason text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    created_by uuid
);


--
-- Name: chapter_contents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.chapter_contents (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    chapter_id uuid NOT NULL,
    title text NOT NULL,
    kind text DEFAULT 'pdf'::text NOT NULL,
    storage_path text,
    url text,
    mime_type text,
    size_bytes bigint,
    uploaded_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chapter_contents_kind_check CHECK ((kind = ANY (ARRAY['pdf'::text, 'link'::text, 'note'::text])))
);


--
-- Name: chapters; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.chapters (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    subject_id uuid NOT NULL,
    title text NOT NULL,
    description text DEFAULT ''::text NOT NULL,
    "position" integer DEFAULT 0 NOT NULL,
    weight_percent numeric(6,2) DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chapters_weight_percent_check CHECK (((weight_percent >= (0)::numeric) AND (weight_percent <= (100)::numeric)))
);


--
-- Name: class_enrollment_codes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.class_enrollment_codes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    class_id uuid NOT NULL,
    code text NOT NULL,
    code_normalized text NOT NULL,
    label text DEFAULT ''::text NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    expires_at timestamp with time zone,
    max_uses integer,
    use_count integer DEFAULT 0 NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    last_used_at timestamp with time zone,
    CONSTRAINT class_enrollment_codes_max_uses_check CHECK (((max_uses IS NULL) OR (max_uses > 0))),
    CONSTRAINT class_enrollment_codes_use_count_check CHECK ((use_count >= 0))
);


--
-- Name: class_subjects; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.class_subjects (
    class_id uuid NOT NULL,
    subject_id uuid NOT NULL
);


--
-- Name: classes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.classes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code text NOT NULL,
    name text NOT NULL,
    semester_id uuid NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: midterm_chapters; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.midterm_chapters (
    midterm_id uuid NOT NULL,
    chapter_id uuid NOT NULL
);


--
-- Name: midterm_subjects; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.midterm_subjects (
    midterm_id uuid NOT NULL,
    subject_id uuid NOT NULL
);


--
-- Name: midterms; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.midterms (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    semester_id uuid NOT NULL,
    code text NOT NULL,
    name text NOT NULL,
    "position" integer DEFAULT 0 NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: TABLE midterms; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.midterms IS 'Exam periods. Each midterm owns its subjects, chapters and graded quiz assignments.';


--
-- Name: questions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.questions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    subject_id uuid NOT NULL,
    chapter_id uuid NOT NULL,
    topic_id uuid NOT NULL,
    prompt text NOT NULL,
    concept text DEFAULT ''::text NOT NULL,
    difficulty text DEFAULT 'moderate'::text NOT NULL,
    type text DEFAULT 'conceptual'::text NOT NULL,
    options jsonb NOT NULL,
    correct_option integer,
    "position" integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    question_kind text DEFAULT 'mcq'::text NOT NULL,
    expected_answer text,
    answer_hint text,
    CONSTRAINT questions_correct_option_check CHECK (((correct_option IS NULL) OR ((correct_option >= 0) AND (correct_option <= 3)))),
    CONSTRAINT questions_difficulty_check CHECK ((difficulty = ANY (ARRAY['easy'::text, 'moderate'::text, 'difficult'::text]))),
    CONSTRAINT questions_question_kind_check CHECK ((question_kind = ANY (ARRAY['mcq'::text, 'short_answer'::text, 'long_answer'::text]))),
    CONSTRAINT questions_type_check CHECK ((type = ANY (ARRAY['conceptual'::text, 'scenario'::text, 'application'::text, 'analytical'::text, 'direct'::text])))
);


--
-- Name: quiz_assignments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.quiz_assignments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    title text NOT NULL,
    description text DEFAULT ''::text NOT NULL,
    class_id uuid NOT NULL,
    midterm_id uuid,
    student_id uuid,
    subject_id uuid NOT NULL,
    chapter_id uuid,
    question_count integer NOT NULL,
    due_at timestamp with time zone,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    created_by uuid,
    question_kinds text[] DEFAULT '{mcq}'::text[] NOT NULL,
    difficulty_mode text DEFAULT 'mixed'::text NOT NULL,
    question_types text[] DEFAULT '{conceptual,scenario,application,analytical,direct}'::text[] NOT NULL,
    CONSTRAINT quiz_assignments_difficulty_mode_check CHECK ((difficulty_mode = ANY (ARRAY['easy'::text, 'moderate'::text, 'difficult'::text, 'mixed'::text]))),
    CONSTRAINT quiz_assignments_question_count_check CHECK (((question_count >= 1) AND (question_count <= 100))),
    CONSTRAINT quiz_assignments_question_kinds_check CHECK (((cardinality(question_kinds) > 0) AND (array_position(question_kinds, NULL::text) IS NULL) AND (question_kinds <@ ARRAY['mcq'::text, 'short_answer'::text, 'long_answer'::text]))),
    CONSTRAINT quiz_assignments_question_types_check CHECK (((cardinality(question_types) > 0) AND (array_position(question_types, NULL::text) IS NULL) AND (question_types <@ ARRAY['conceptual'::text, 'scenario'::text, 'application'::text, 'analytical'::text, 'direct'::text])))
);


--
-- Name: semesters; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.semesters (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code text NOT NULL,
    name text NOT NULL,
    starts_on date,
    ends_on date,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: midterm_overview; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.midterm_overview WITH (security_invoker='true') AS
 SELECT m.id,
    m.semester_id,
    s.name AS semester_name,
    m.code,
    m.name,
    m."position",
    m.is_active,
    ( SELECT count(*) AS count
           FROM public.midterm_subjects
          WHERE (midterm_subjects.midterm_id = m.id)) AS subject_count,
    ( SELECT count(*) AS count
           FROM public.midterm_chapters
          WHERE (midterm_chapters.midterm_id = m.id)) AS chapter_count,
    ( SELECT count(*) AS count
           FROM public.chapters c
          WHERE (EXISTS ( SELECT 1
                   FROM public.midterm_chapters mc
                  WHERE ((mc.midterm_id = m.id) AND (mc.chapter_id = c.id))))) AS existing_chapter_count,
    ( SELECT count(*) AS count
           FROM public.questions q
          WHERE ((EXISTS ( SELECT 1
                   FROM public.midterm_subjects ms
                  WHERE ((ms.midterm_id = m.id) AND (ms.subject_id = q.subject_id)))) AND (EXISTS ( SELECT 1
                   FROM public.midterm_chapters mc
                  WHERE ((mc.midterm_id = m.id) AND (mc.chapter_id = q.chapter_id)))))) AS question_count,
    ( SELECT count(*) AS count
           FROM public.quiz_assignments a
          WHERE (a.midterm_id = m.id)) AS assignment_count,
    m.created_at,
    m.updated_at
   FROM (public.midterms m
     LEFT JOIN public.semesters s ON ((s.id = m.semester_id)));


--
-- Name: profiles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.profiles (
    id uuid NOT NULL,
    email text NOT NULL,
    full_name text DEFAULT ''::text NOT NULL,
    role public.user_role DEFAULT 'student'::public.user_role NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    class_id uuid,
    semester_id uuid
);


--
-- Name: question_assets; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.question_assets (
    question_id uuid NOT NULL,
    image_path text,
    image_title text DEFAULT ''::text NOT NULL,
    image_mime_type text,
    image_size_bytes integer,
    pdf_path text,
    pdf_title text DEFAULT ''::text NOT NULL,
    pdf_mime_type text,
    pdf_size_bytes integer,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: quiz_assignment_topics; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.quiz_assignment_topics (
    assignment_id uuid NOT NULL,
    topic_id uuid NOT NULL
);


--
-- Name: schema_migrations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.schema_migrations (
    filename text NOT NULL,
    checksum text NOT NULL,
    applied_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: security_settings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.security_settings (
    id boolean DEFAULT true NOT NULL,
    allowed_email_domains text[] DEFAULT '{}'::text[] NOT NULL,
    rate_limit_enabled boolean DEFAULT true NOT NULL,
    rate_limit_window_ms integer DEFAULT 60000 NOT NULL,
    rate_limit_max integer DEFAULT 120 NOT NULL,
    rate_limit_ip_max integer DEFAULT 300 NOT NULL,
    rate_limit_overall_max integer DEFAULT 2000 NOT NULL,
    rate_limit_auth_max integer DEFAULT 30 NOT NULL,
    rate_limit_submit_max integer DEFAULT 10 NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_by uuid,
    CONSTRAINT security_settings_id_check CHECK (id),
    CONSTRAINT security_settings_rate_limit_auth_max_check CHECK (((rate_limit_auth_max >= 1) AND (rate_limit_auth_max <= 100000))),
    CONSTRAINT security_settings_rate_limit_ip_max_check CHECK (((rate_limit_ip_max >= 1) AND (rate_limit_ip_max <= 100000))),
    CONSTRAINT security_settings_rate_limit_max_check CHECK (((rate_limit_max >= 1) AND (rate_limit_max <= 100000))),
    CONSTRAINT security_settings_rate_limit_overall_max_check CHECK (((rate_limit_overall_max >= 1) AND (rate_limit_overall_max <= 1000000))),
    CONSTRAINT security_settings_rate_limit_submit_max_check CHECK (((rate_limit_submit_max >= 1) AND (rate_limit_submit_max <= 100000))),
    CONSTRAINT security_settings_rate_limit_window_ms_check CHECK (((rate_limit_window_ms >= 1000) AND (rate_limit_window_ms <= 3600000)))
);


--
-- Name: session; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.session (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    "expiresAt" timestamp with time zone NOT NULL,
    token text NOT NULL,
    "createdAt" timestamp with time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
    "ipAddress" text,
    "userAgent" text,
    "userId" uuid NOT NULL
);


--
-- Name: subjects; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.subjects (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    slug text NOT NULL,
    name text NOT NULL,
    description text DEFAULT ''::text NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: topics; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.topics (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    chapter_id uuid NOT NULL,
    title text NOT NULL,
    description text DEFAULT ''::text NOT NULL,
    "position" integer DEFAULT 0 NOT NULL,
    weight_percent numeric(6,2) DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT topics_weight_percent_check CHECK (((weight_percent >= (0)::numeric) AND (weight_percent <= (100)::numeric)))
);


--
-- Name: user; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."user" (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text DEFAULT ''::text NOT NULL,
    email text NOT NULL,
    "emailVerified" boolean DEFAULT false NOT NULL,
    image text,
    "createdAt" timestamp with time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: verification; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.verification (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    identifier text NOT NULL,
    value text NOT NULL,
    "expiresAt" timestamp with time zone NOT NULL,
    "createdAt" timestamp with time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: account account_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account
    ADD CONSTRAINT account_pkey PRIMARY KEY (id);


--
-- Name: account account_providerId_accountId_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account
    ADD CONSTRAINT "account_providerId_accountId_key" UNIQUE ("providerId", "accountId");


--
-- Name: attempt_responses attempt_responses_attempt_id_question_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attempt_responses
    ADD CONSTRAINT attempt_responses_attempt_id_question_id_key UNIQUE (attempt_id, question_id);


--
-- Name: attempt_responses attempt_responses_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attempt_responses
    ADD CONSTRAINT attempt_responses_pkey PRIMARY KEY (id);


--
-- Name: attempts attempts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attempts
    ADD CONSTRAINT attempts_pkey PRIMARY KEY (id);


--
-- Name: blocked_users blocked_users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.blocked_users
    ADD CONSTRAINT blocked_users_pkey PRIMARY KEY (user_id);


--
-- Name: chapter_contents chapter_contents_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chapter_contents
    ADD CONSTRAINT chapter_contents_pkey PRIMARY KEY (id);


--
-- Name: chapters chapters_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chapters
    ADD CONSTRAINT chapters_pkey PRIMARY KEY (id);


--
-- Name: class_enrollment_codes class_enrollment_codes_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.class_enrollment_codes
    ADD CONSTRAINT class_enrollment_codes_code_key UNIQUE (code);


--
-- Name: class_enrollment_codes class_enrollment_codes_code_normalized_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.class_enrollment_codes
    ADD CONSTRAINT class_enrollment_codes_code_normalized_key UNIQUE (code_normalized);


--
-- Name: class_enrollment_codes class_enrollment_codes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.class_enrollment_codes
    ADD CONSTRAINT class_enrollment_codes_pkey PRIMARY KEY (id);


--
-- Name: class_subjects class_subjects_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.class_subjects
    ADD CONSTRAINT class_subjects_pkey PRIMARY KEY (class_id, subject_id);


--
-- Name: classes classes_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.classes
    ADD CONSTRAINT classes_code_key UNIQUE (code);


--
-- Name: classes classes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.classes
    ADD CONSTRAINT classes_pkey PRIMARY KEY (id);


--
-- Name: midterm_chapters midterm_chapters_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.midterm_chapters
    ADD CONSTRAINT midterm_chapters_pkey PRIMARY KEY (midterm_id, chapter_id);


--
-- Name: midterm_subjects midterm_subjects_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.midterm_subjects
    ADD CONSTRAINT midterm_subjects_pkey PRIMARY KEY (midterm_id, subject_id);


--
-- Name: midterms midterms_code_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.midterms
    ADD CONSTRAINT midterms_code_unique UNIQUE (semester_id, code);


--
-- Name: midterms midterms_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.midterms
    ADD CONSTRAINT midterms_pkey PRIMARY KEY (id);


--
-- Name: profiles profiles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_pkey PRIMARY KEY (id);


--
-- Name: question_assets question_assets_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.question_assets
    ADD CONSTRAINT question_assets_pkey PRIMARY KEY (question_id);


--
-- Name: questions questions_mcq_shape_check; Type: CHECK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public.questions
    ADD CONSTRAINT questions_mcq_shape_check CHECK (
CASE
    WHEN (question_kind <> 'mcq'::text) THEN true
    WHEN (jsonb_typeof(options) <> 'array'::text) THEN true
    ELSE ((jsonb_array_length(options) = ANY (ARRAY[0, 4])) AND (correct_option IS NOT NULL))
END) NOT VALID;


--
-- Name: questions questions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.questions
    ADD CONSTRAINT questions_pkey PRIMARY KEY (id);


--
-- Name: quiz_assignment_topics quiz_assignment_topics_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quiz_assignment_topics
    ADD CONSTRAINT quiz_assignment_topics_pkey PRIMARY KEY (assignment_id, topic_id);


--
-- Name: quiz_assignments quiz_assignments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quiz_assignments
    ADD CONSTRAINT quiz_assignments_pkey PRIMARY KEY (id);


--
-- Name: schema_migrations schema_migrations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.schema_migrations
    ADD CONSTRAINT schema_migrations_pkey PRIMARY KEY (filename);


--
-- Name: security_settings security_settings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.security_settings
    ADD CONSTRAINT security_settings_pkey PRIMARY KEY (id);


--
-- Name: semesters semesters_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.semesters
    ADD CONSTRAINT semesters_code_key UNIQUE (code);


--
-- Name: semesters semesters_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.semesters
    ADD CONSTRAINT semesters_pkey PRIMARY KEY (id);


--
-- Name: session session_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.session
    ADD CONSTRAINT session_pkey PRIMARY KEY (id);


--
-- Name: session session_token_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.session
    ADD CONSTRAINT session_token_key UNIQUE (token);


--
-- Name: subjects subjects_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subjects
    ADD CONSTRAINT subjects_pkey PRIMARY KEY (id);


--
-- Name: subjects subjects_slug_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subjects
    ADD CONSTRAINT subjects_slug_key UNIQUE (slug);


--
-- Name: topics topics_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.topics
    ADD CONSTRAINT topics_pkey PRIMARY KEY (id);


--
-- Name: user user_email_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."user"
    ADD CONSTRAINT user_email_key UNIQUE (email);


--
-- Name: user user_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."user"
    ADD CONSTRAINT user_pkey PRIMARY KEY (id);


--
-- Name: verification verification_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.verification
    ADD CONSTRAINT verification_pkey PRIMARY KEY (id);


--
-- Name: account_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX account_user_id_idx ON public.account USING btree ("userId");


--
-- Name: attempt_responses_attempt_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX attempt_responses_attempt_idx ON public.attempt_responses USING btree (attempt_id);


--
-- Name: attempt_responses_concept_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX attempt_responses_concept_idx ON public.attempt_responses USING btree (category_id, concept);


--
-- Name: attempt_responses_student_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX attempt_responses_student_idx ON public.attempt_responses USING btree (student_id, submitted_at DESC);


--
-- Name: attempts_active_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX attempts_active_idx ON public.attempts USING btree (student_id) WHERE ((status = 'in_progress'::public.attempt_status) AND (voided_at IS NULL));


--
-- Name: attempts_active_started_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX attempts_active_started_idx ON public.attempts USING btree (student_id, started_at DESC) WHERE ((status = 'in_progress'::public.attempt_status) AND (voided_at IS NULL));


--
-- Name: attempts_one_active_per_student_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX attempts_one_active_per_student_idx ON public.attempts USING btree (student_id) WHERE ((status = 'in_progress'::public.attempt_status) AND (voided_at IS NULL));


--
-- Name: attempts_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX attempts_status_idx ON public.attempts USING btree (status);


--
-- Name: attempts_student_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX attempts_student_idx ON public.attempts USING btree (student_id, submitted_at DESC);


--
-- Name: attempts_student_started_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX attempts_student_started_idx ON public.attempts USING btree (student_id, started_at DESC);


--
-- Name: attempts_student_status_voided_submitted_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX attempts_student_status_voided_submitted_idx ON public.attempts USING btree (student_id, status, voided_at, submitted_at DESC);


--
-- Name: blocked_users_updated_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX blocked_users_updated_idx ON public.blocked_users USING btree (updated_at DESC);


--
-- Name: chapters_subject_title_key_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX chapters_subject_title_key_idx ON public.chapters USING btree (subject_id, lower(btrim(title)));


--
-- Name: idx_chapter_contents_chapter; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_chapter_contents_chapter ON public.chapter_contents USING btree (chapter_id);


--
-- Name: idx_chapter_contents_chapter_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_chapter_contents_chapter_created ON public.chapter_contents USING btree (chapter_id, created_at DESC);


--
-- Name: idx_chapters_subject; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_chapters_subject ON public.chapters USING btree (subject_id, "position");


--
-- Name: idx_class_subjects_subject; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_class_subjects_subject ON public.class_subjects USING btree (subject_id);


--
-- Name: idx_classes_semester; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_classes_semester ON public.classes USING btree (semester_id);


--
-- Name: idx_enrollment_codes_active; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_enrollment_codes_active ON public.class_enrollment_codes USING btree (is_active, expires_at);


--
-- Name: idx_enrollment_codes_class; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_enrollment_codes_class ON public.class_enrollment_codes USING btree (class_id);


--
-- Name: idx_profiles_email; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_profiles_email ON public.profiles USING btree (lower(email));


--
-- Name: idx_questions_chapter; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_questions_chapter ON public.questions USING btree (chapter_id);


--
-- Name: idx_questions_question_kind; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_questions_question_kind ON public.questions USING btree (question_kind);


--
-- Name: idx_questions_subject; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_questions_subject ON public.questions USING btree (subject_id);


--
-- Name: idx_questions_subject_topic; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_questions_subject_topic ON public.questions USING btree (subject_id, topic_id);


--
-- Name: idx_questions_topic; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_questions_topic ON public.questions USING btree (topic_id);


--
-- Name: idx_topics_chapter; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_topics_chapter ON public.topics USING btree (chapter_id, "position");


--
-- Name: midterm_chapters_chapter_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX midterm_chapters_chapter_idx ON public.midterm_chapters USING btree (chapter_id);


--
-- Name: midterm_subjects_subject_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX midterm_subjects_subject_idx ON public.midterm_subjects USING btree (subject_id);


--
-- Name: midterms_active_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX midterms_active_idx ON public.midterms USING btree (is_active) WHERE is_active;


--
-- Name: midterms_semester_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX midterms_semester_idx ON public.midterms USING btree (semester_id, "position", name);


--
-- Name: profiles_email_exact_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX profiles_email_exact_idx ON public.profiles USING btree (email);


--
-- Name: profiles_role_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX profiles_role_idx ON public.profiles USING btree (role);


--
-- Name: questions_scope_kind_difficulty_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX questions_scope_kind_difficulty_idx ON public.questions USING btree (subject_id, topic_id, question_kind, difficulty, type, "position", id);


--
-- Name: questions_subject_topic_prompt_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX questions_subject_topic_prompt_key ON public.questions USING btree (topic_id, md5(prompt));


--
-- Name: quiz_assignment_topics_topic_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX quiz_assignment_topics_topic_idx ON public.quiz_assignment_topics USING btree (topic_id);


--
-- Name: quiz_assignments_class_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX quiz_assignments_class_idx ON public.quiz_assignments USING btree (class_id, is_active);


--
-- Name: quiz_assignments_midterm_active_class_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX quiz_assignments_midterm_active_class_idx ON public.quiz_assignments USING btree (midterm_id, is_active, class_id);


--
-- Name: quiz_assignments_midterm_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX quiz_assignments_midterm_idx ON public.quiz_assignments USING btree (midterm_id);


--
-- Name: quiz_assignments_student_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX quiz_assignments_student_idx ON public.quiz_assignments USING btree (student_id);


--
-- Name: session_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX session_user_id_idx ON public.session USING btree ("userId");


--
-- Name: topics_chapter_title_key_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX topics_chapter_title_key_idx ON public.topics USING btree (chapter_id, lower(btrim(title)));


--
-- Name: verification_identifier_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX verification_identifier_idx ON public.verification USING btree (identifier);


--
-- Name: class_enrollment_codes trg_enrollment_code_normalize; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_enrollment_code_normalize BEFORE INSERT OR UPDATE OF code ON public.class_enrollment_codes FOR EACH ROW EXECUTE FUNCTION public.class_enrollment_code_before_write();


--
-- Name: account account_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account
    ADD CONSTRAINT "account_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."user"(id) ON DELETE CASCADE;


--
-- Name: attempt_responses attempt_responses_attempt_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attempt_responses
    ADD CONSTRAINT attempt_responses_attempt_id_fkey FOREIGN KEY (attempt_id) REFERENCES public.attempts(id) ON DELETE CASCADE;


--
-- Name: attempt_responses attempt_responses_midterm_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attempt_responses
    ADD CONSTRAINT attempt_responses_midterm_id_fkey FOREIGN KEY (midterm_id) REFERENCES public.midterms(id) ON DELETE SET NULL;


--
-- Name: attempt_responses attempt_responses_student_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attempt_responses
    ADD CONSTRAINT attempt_responses_student_id_fkey FOREIGN KEY (student_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: attempt_responses attempt_responses_subject_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attempt_responses
    ADD CONSTRAINT attempt_responses_subject_id_fkey FOREIGN KEY (subject_id) REFERENCES public.subjects(id) ON DELETE SET NULL;


--
-- Name: attempts attempts_assignment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attempts
    ADD CONSTRAINT attempts_assignment_id_fkey FOREIGN KEY (assignment_id) REFERENCES public.quiz_assignments(id) ON DELETE SET NULL;


--
-- Name: attempts attempts_chapter_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attempts
    ADD CONSTRAINT attempts_chapter_id_fkey FOREIGN KEY (chapter_id) REFERENCES public.chapters(id) ON DELETE SET NULL;


--
-- Name: attempts attempts_midterm_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attempts
    ADD CONSTRAINT attempts_midterm_id_fkey FOREIGN KEY (midterm_id) REFERENCES public.midterms(id) ON DELETE SET NULL;


--
-- Name: attempts attempts_student_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attempts
    ADD CONSTRAINT attempts_student_id_fkey FOREIGN KEY (student_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: attempts attempts_subject_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attempts
    ADD CONSTRAINT attempts_subject_id_fkey FOREIGN KEY (subject_id) REFERENCES public.subjects(id) ON DELETE SET NULL;


--
-- Name: blocked_users blocked_users_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.blocked_users
    ADD CONSTRAINT blocked_users_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- Name: blocked_users blocked_users_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.blocked_users
    ADD CONSTRAINT blocked_users_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: chapter_contents chapter_contents_chapter_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chapter_contents
    ADD CONSTRAINT chapter_contents_chapter_id_fkey FOREIGN KEY (chapter_id) REFERENCES public.chapters(id) ON DELETE CASCADE;


--
-- Name: chapter_contents chapter_contents_uploaded_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chapter_contents
    ADD CONSTRAINT chapter_contents_uploaded_by_fkey FOREIGN KEY (uploaded_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- Name: chapters chapters_subject_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chapters
    ADD CONSTRAINT chapters_subject_id_fkey FOREIGN KEY (subject_id) REFERENCES public.subjects(id) ON DELETE CASCADE;


--
-- Name: class_enrollment_codes class_enrollment_codes_class_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.class_enrollment_codes
    ADD CONSTRAINT class_enrollment_codes_class_id_fkey FOREIGN KEY (class_id) REFERENCES public.classes(id) ON DELETE CASCADE;


--
-- Name: class_enrollment_codes class_enrollment_codes_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.class_enrollment_codes
    ADD CONSTRAINT class_enrollment_codes_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- Name: class_subjects class_subjects_class_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.class_subjects
    ADD CONSTRAINT class_subjects_class_id_fkey FOREIGN KEY (class_id) REFERENCES public.classes(id) ON DELETE CASCADE;


--
-- Name: class_subjects class_subjects_subject_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.class_subjects
    ADD CONSTRAINT class_subjects_subject_id_fkey FOREIGN KEY (subject_id) REFERENCES public.subjects(id) ON DELETE CASCADE;


--
-- Name: classes classes_semester_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.classes
    ADD CONSTRAINT classes_semester_id_fkey FOREIGN KEY (semester_id) REFERENCES public.semesters(id) ON DELETE CASCADE;


--
-- Name: midterm_chapters midterm_chapters_chapter_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.midterm_chapters
    ADD CONSTRAINT midterm_chapters_chapter_id_fkey FOREIGN KEY (chapter_id) REFERENCES public.chapters(id) ON DELETE CASCADE;


--
-- Name: midterm_chapters midterm_chapters_midterm_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.midterm_chapters
    ADD CONSTRAINT midterm_chapters_midterm_id_fkey FOREIGN KEY (midterm_id) REFERENCES public.midterms(id) ON DELETE CASCADE;


--
-- Name: midterm_subjects midterm_subjects_midterm_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.midterm_subjects
    ADD CONSTRAINT midterm_subjects_midterm_id_fkey FOREIGN KEY (midterm_id) REFERENCES public.midterms(id) ON DELETE CASCADE;


--
-- Name: midterm_subjects midterm_subjects_subject_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.midterm_subjects
    ADD CONSTRAINT midterm_subjects_subject_id_fkey FOREIGN KEY (subject_id) REFERENCES public.subjects(id) ON DELETE CASCADE;


--
-- Name: midterms midterms_semester_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.midterms
    ADD CONSTRAINT midterms_semester_id_fkey FOREIGN KEY (semester_id) REFERENCES public.semesters(id) ON DELETE CASCADE;


--
-- Name: profiles profiles_class_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_class_id_fkey FOREIGN KEY (class_id) REFERENCES public.classes(id) ON DELETE SET NULL;


--
-- Name: profiles profiles_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: profiles profiles_semester_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_semester_id_fkey FOREIGN KEY (semester_id) REFERENCES public.semesters(id) ON DELETE SET NULL;


--
-- Name: question_assets question_assets_question_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.question_assets
    ADD CONSTRAINT question_assets_question_id_fkey FOREIGN KEY (question_id) REFERENCES public.questions(id) ON DELETE CASCADE;


--
-- Name: questions questions_chapter_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.questions
    ADD CONSTRAINT questions_chapter_id_fkey FOREIGN KEY (chapter_id) REFERENCES public.chapters(id) ON DELETE CASCADE;


--
-- Name: questions questions_subject_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.questions
    ADD CONSTRAINT questions_subject_id_fkey FOREIGN KEY (subject_id) REFERENCES public.subjects(id) ON DELETE CASCADE;


--
-- Name: questions questions_topic_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.questions
    ADD CONSTRAINT questions_topic_id_fkey FOREIGN KEY (topic_id) REFERENCES public.topics(id) ON DELETE CASCADE;


--
-- Name: quiz_assignment_topics quiz_assignment_topics_assignment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quiz_assignment_topics
    ADD CONSTRAINT quiz_assignment_topics_assignment_id_fkey FOREIGN KEY (assignment_id) REFERENCES public.quiz_assignments(id) ON DELETE CASCADE;


--
-- Name: quiz_assignment_topics quiz_assignment_topics_topic_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quiz_assignment_topics
    ADD CONSTRAINT quiz_assignment_topics_topic_id_fkey FOREIGN KEY (topic_id) REFERENCES public.topics(id) ON DELETE CASCADE;


--
-- Name: quiz_assignments quiz_assignments_chapter_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quiz_assignments
    ADD CONSTRAINT quiz_assignments_chapter_id_fkey FOREIGN KEY (chapter_id) REFERENCES public.chapters(id) ON DELETE SET NULL;


--
-- Name: quiz_assignments quiz_assignments_class_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quiz_assignments
    ADD CONSTRAINT quiz_assignments_class_id_fkey FOREIGN KEY (class_id) REFERENCES public.classes(id) ON DELETE CASCADE;


--
-- Name: quiz_assignments quiz_assignments_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quiz_assignments
    ADD CONSTRAINT quiz_assignments_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- Name: quiz_assignments quiz_assignments_midterm_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quiz_assignments
    ADD CONSTRAINT quiz_assignments_midterm_id_fkey FOREIGN KEY (midterm_id) REFERENCES public.midterms(id) ON DELETE SET NULL;


--
-- Name: quiz_assignments quiz_assignments_student_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quiz_assignments
    ADD CONSTRAINT quiz_assignments_student_id_fkey FOREIGN KEY (student_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: quiz_assignments quiz_assignments_subject_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quiz_assignments
    ADD CONSTRAINT quiz_assignments_subject_id_fkey FOREIGN KEY (subject_id) REFERENCES public.subjects(id) ON DELETE CASCADE;


--
-- Name: security_settings security_settings_updated_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.security_settings
    ADD CONSTRAINT security_settings_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- Name: session session_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.session
    ADD CONSTRAINT "session_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."user"(id) ON DELETE CASCADE;


--
-- Name: topics topics_chapter_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.topics
    ADD CONSTRAINT topics_chapter_id_fkey FOREIGN KEY (chapter_id) REFERENCES public.chapters(id) ON DELETE CASCADE;


--
-- Name: attempt_responses; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.attempt_responses ENABLE ROW LEVEL SECURITY;

--
-- Name: attempts; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.attempts ENABLE ROW LEVEL SECURITY;

--
-- Name: blocked_users; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.blocked_users ENABLE ROW LEVEL SECURITY;

--
-- Name: chapter_contents; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.chapter_contents ENABLE ROW LEVEL SECURITY;

--
-- Name: chapters; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.chapters ENABLE ROW LEVEL SECURITY;

--
-- Name: class_enrollment_codes; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.class_enrollment_codes ENABLE ROW LEVEL SECURITY;

--
-- Name: class_subjects; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.class_subjects ENABLE ROW LEVEL SECURITY;

--
-- Name: classes; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.classes ENABLE ROW LEVEL SECURITY;

--
-- Name: midterm_chapters; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.midterm_chapters ENABLE ROW LEVEL SECURITY;

--
-- Name: midterm_subjects; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.midterm_subjects ENABLE ROW LEVEL SECURITY;

--
-- Name: midterms; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.midterms ENABLE ROW LEVEL SECURITY;

--
-- Name: profiles; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

--
-- Name: question_assets; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.question_assets ENABLE ROW LEVEL SECURITY;

--
-- Name: questions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.questions ENABLE ROW LEVEL SECURITY;

--
-- Name: quiz_assignment_topics; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.quiz_assignment_topics ENABLE ROW LEVEL SECURITY;

--
-- Name: quiz_assignments; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.quiz_assignments ENABLE ROW LEVEL SECURITY;

--
-- Name: schema_migrations; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.schema_migrations ENABLE ROW LEVEL SECURITY;

--
-- Name: security_settings; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.security_settings ENABLE ROW LEVEL SECURITY;

--
-- Name: semesters; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.semesters ENABLE ROW LEVEL SECURITY;

--
-- Name: subjects; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.subjects ENABLE ROW LEVEL SECURITY;

--
-- Name: topics; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.topics ENABLE ROW LEVEL SECURITY;

--
-- PostgreSQL database dump complete
--

\unrestrict UteeNvJDIeT1gd0mOSypKvAEcFxiw1ItT6ufapGMWu2nf7uT7vhIzquSTWifoKF

