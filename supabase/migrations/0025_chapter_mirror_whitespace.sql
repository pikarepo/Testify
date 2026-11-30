-- Collapse internal whitespace when detecting chapter-mirror topics.
--
-- 0024 dropped a topic only when
--   lower(btrim(topic.title)) = lower(btrim(chapter.title))
-- so a generator that emitted "Conversions:   Binary" (doubled inner space,
-- same wording) still created an empty duplicate next to the chapter. Verified
-- on production: that variant survived while the exact-title mirror was
-- dropped.
--
-- Normalise whitespace runs to a single space on both sides before comparing.
-- Only the helper is replaced; public.import_catalog_bulk() already calls it,
-- so the wrapper from 0024 needs no change.
--
-- Replay-safe: the function is replaced, never stacked. 0024 must stay as it
-- is (it is already recorded in public.schema_migrations on deployed servers).

do $mig$
begin
  if to_regclass('public.topics') is null
     or to_regprocedure('public.import_catalog_bulk_base(jsonb)') is null then
    raise notice '0025: catalog importer missing; skipping mirror-topic guard';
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
                          regexp_replace(
                            lower(btrim(coalesce(tp.elem->>'title', ''))),
                            '\s+', ' ', 'g'
                          ) =
                          regexp_replace(
                            lower(btrim(coalesce(ch.elem->>'title', ''))),
                            '\s+', ' ', 'g'
                          )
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

  if to_regrole('anon') is not null then
    execute 'revoke all on function public.catalog_payload_without_mirror_topics(jsonb) from anon';
  end if;
  if to_regrole('authenticated') is not null then
    execute 'revoke all on function public.catalog_payload_without_mirror_topics(jsonb) from authenticated';
  end if;
  if to_regrole('service_role') is not null then
    execute 'grant execute on function public.catalog_payload_without_mirror_topics(jsonb) to service_role';
  end if;
end
$mig$;

notify pgrst, 'reload schema';
