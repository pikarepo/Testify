-- Replay-safe guard for 0016's one-active-attempt unique index.
--
-- 0016 creates a partial unique index on (student_id) where
-- status = 'in_progress' and voided_at is null. A server that already allowed
-- two active attempts for one student cannot create that index, so its whole
-- migration transaction rolls back. Fresh databases have no such rows; this
-- file is a no-op there. On an already-populated node it voids only the older
-- duplicates (keeping the newest active attempt), so the index can be created.
--
-- This file sorts after 0015_harden_import_idempotency.sql and before
-- 0016_final_state_reassert.sql. It is safe to replay: after the first run no
-- student has more than one active attempt.

do $mig$
begin
  if to_regclass('public.attempts') is null then
    raise notice '0015_zz: public.attempts missing; skipping active-attempt guard';
    return;
  end if;

  if not exists (
    select 1
      from information_schema.columns
     where table_schema = 'public'
       and table_name = 'attempts'
       and column_name in ('student_id', 'status', 'voided_at')
  ) then
    raise notice '0015_zz: attempts columns missing; skipping active-attempt guard';
    return;
  end if;

  if exists (
    select 1
      from information_schema.columns
     where table_schema = 'public'
       and table_name = 'attempts'
       and column_name = 'void_reason'
  ) then
    with ranked as (
      select id,
             row_number() over (
               partition by student_id
               order by started_at desc, id desc
             ) as rn
        from public.attempts
       where status = 'in_progress'
         and voided_at is null
    )
    update public.attempts a
       set voided_at = now(),
           void_reason = 'Superseded by a newer active attempt'
      from ranked r
     where a.id = r.id
       and r.rn > 1;
  else
    with ranked as (
      select id,
             row_number() over (
               partition by student_id
               order by started_at desc, id desc
             ) as rn
        from public.attempts
       where status = 'in_progress'
         and voided_at is null
    )
    update public.attempts a
       set voided_at = now()
      from ranked r
     where a.id = r.id
       and r.rn > 1;
  end if;
end
$mig$;
