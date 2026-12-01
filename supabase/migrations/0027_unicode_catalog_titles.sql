-- Canonicalise multilingual catalog titles before import dedupe.
--
-- 0015/0018/0024/0025 compare titles with lower(btrim(...)) and compare prompts
-- with md5(prompt). Those keys do not fold Unicode whitespace (NBSP and friends),
-- do not collapse internal whitespace runs, and do not normalise composed vs
-- decomposed text. Visually identical Urdu/Latin/CJK titles can therefore be
-- imported as duplicates, and a title can collide with a different one.
--
-- This migration adds canonical-key helpers and makes the existing importer
-- wrapper normalise title/name/prompt text in the payload before it reaches the
-- base importer. It does not touch already-stored rows (safe to replay).

do $mig$
declare
  v_has_normalize boolean := true;
begin
  -- Probe by execution: to_regprocedure() does not see normalize() on every
  -- supported Postgres build even when the function itself is callable.
  begin
    perform pg_catalog.normalize('x'::text);
  exception when undefined_function then
    v_has_normalize := false;
  end;

  if v_has_normalize then
    execute $ddl$
      create or replace function public.catalog_text_nfc(value text)
      returns text language sql immutable parallel safe
      as $fn$ select pg_catalog.normalize(value) $fn$
    $ddl$;
  else
    execute $ddl$
      create or replace function public.catalog_text_nfc(value text)
      returns text language sql immutable parallel safe
      as $fn$ select value $fn$
    $ddl$;
  end if;
end
$mig$;

create or replace function public.catalog_title_normalized(value text)
returns text
language sql
immutable
set search_path = public, pg_temp
as $fn$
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
$fn$;

create or replace function public.catalog_title_key(value text)
returns text
language sql
immutable
set search_path = public, pg_temp
as $fn$
  select lower(public.catalog_title_normalized(value))
$fn$;

-- Normalise only human-authored identity fields. Descriptions and option text
-- are left untouched so authored content keeps its original formatting.
create or replace function public.catalog_normalize_payload_text(node jsonb)
returns jsonb
language plpgsql
immutable
set search_path = public, pg_temp
as $fn$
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
$fn$;

-- Same mirror-topic guard as 0025, now operating on canonical text.
create or replace function public.catalog_payload_without_mirror_topics(payload jsonb)
returns jsonb
language sql
immutable
set search_path = public, pg_temp
as $fn$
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
$fn$;

do $mig$
begin
  if to_regrole('anon') is not null then
    execute 'revoke all on function public.catalog_title_normalized(text) from anon';
    execute 'revoke all on function public.catalog_title_key(text) from anon';
    execute 'revoke all on function public.catalog_text_nfc(text) from anon';
    execute 'revoke all on function public.catalog_normalize_payload_text(jsonb) from anon';
  end if;
  if to_regrole('authenticated') is not null then
    execute 'revoke all on function public.catalog_title_normalized(text) from authenticated';
    execute 'revoke all on function public.catalog_title_key(text) from authenticated';
    execute 'revoke all on function public.catalog_text_nfc(text) from authenticated';
    execute 'revoke all on function public.catalog_normalize_payload_text(jsonb) from authenticated';
  end if;
  if to_regrole('service_role') is not null then
    execute 'grant execute on function public.catalog_title_normalized(text) to service_role';
    execute 'grant execute on function public.catalog_title_key(text) to service_role';
    execute 'grant execute on function public.catalog_text_nfc(text) to service_role';
    execute 'grant execute on function public.catalog_normalize_payload_text(jsonb) to service_role';
  end if;
end
$mig$;

notify pgrst, 'reload schema';
