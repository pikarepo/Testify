-- Indexes for the filters and orderings that the API actually issues.
--
-- Each index below maps to a repository query. They exist because the planner
-- must either scan or sort without them; none is speculative.
--
-- 1. profiles (role, full_name)
--    ProfileRepository.listStudents() runs
--      where role = 'student' order by full_name asc
--    The existing single-column role index (0001) narrows the rows but still
--    sorts them in memory. The composite serves the filter and the order.
--
-- 2. attempt_responses (attempt_id, position)
--    AttemptQueryRepository.findResponses() runs
--      where attempt_id = $1 order by position asc
--    The existing attempt_id index (0001) returns the rows unsorted, so every
--    review and result read sorts them. The composite returns them in order.
--
-- 3. questions (subject_id, chapter_id, position, id)
--    Chapter-scoped question reads filter subject_id + chapter_id and order by
--    position, id (listQuestions, deleteQuestions). The 0018 composite index
--    starts with topic_id, so a chapter filter cannot use it for the ordering,
--    and idx_questions_chapter (0004) cannot use subject_id. This composite
--    serves the pair plus the sort key.
--
-- All statements are guarded so a partially migrated database converges and a
-- replay is a no-op.

create index if not exists profiles_role_full_name_idx
  on public.profiles (role, full_name);

create index if not exists attempt_responses_attempt_position_idx
  on public.attempt_responses (attempt_id, position);

create index if not exists questions_subject_chapter_position_idx
  on public.questions (subject_id, chapter_id, position, id);

-- 4. attempts (started_at desc, id desc)
--    The admin ledger pages without a student filter:
--      order by started_at desc, id desc limit $1 offset $2
--    No index covers started_at alone (0002/0018 both start with student_id),
--    so each page sorts the whole table. The tie-breaker id keeps the order
--    deterministic, which page offsets require.
create index if not exists attempts_started_idx
  on public.attempts (started_at desc, id desc);
