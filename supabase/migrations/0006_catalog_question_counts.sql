-- Set-based question counts for catalog trees.
-- The API used to load every question row into JS and count them in a Map,
-- which required paging through the whole bank and wasted DB/API bandwidth.
-- One grouped SQL call returns the exact per-topic counts instead.
create or replace function public.catalog_question_counts(p_subject_id uuid)
returns table (topic_id uuid, question_count bigint)
language sql
stable
security definer
set search_path = public
as $$
  select q.topic_id, count(*)::bigint as question_count
  from public.questions q
  where q.subject_id = p_subject_id
  group by q.topic_id;
$$;

revoke all on function public.catalog_question_counts(uuid) from public;
grant execute on function public.catalog_question_counts(uuid) to service_role;

-- Set-based grouped stats for the bank-statistics route. The API used to
-- download and decorate every question just to tally topic/difficulty/type.
create or replace function public.catalog_question_stats(p_subject_id uuid)
returns table (topic_id uuid, difficulty text, type text, question_count bigint)
language sql
stable
security definer
set search_path = public
as $$
  select q.topic_id, q.difficulty, q.type, count(*)::bigint as question_count
  from public.questions q
  where q.subject_id = p_subject_id
  group by q.topic_id, q.difficulty, q.type;
$$;

revoke all on function public.catalog_question_stats(uuid) from public;
grant execute on function public.catalog_question_stats(uuid) to service_role;

-- Indexes for the grouped reads above and the catalog filters used app-wide.
create index if not exists idx_questions_subject_topic
  on public.questions (subject_id, topic_id);
create index if not exists idx_chapter_contents_chapter_created
  on public.chapter_contents (chapter_id, created_at desc);
create index if not exists idx_profiles_email
  on public.profiles (lower(email));
create index if not exists attempts_active_started_idx
  on public.attempts (student_id, started_at desc)
  where status = 'in_progress' and voided_at is null;
