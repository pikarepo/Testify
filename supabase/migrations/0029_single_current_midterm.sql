-- Only one midterm may be current per semester. The app selects the current
-- period from active rows, but test/import leftovers can leave several active
-- at once. Position alone is not a safe tie-breaker (a stale row may use a large
-- position), so keep the row the admin most recently edited and retire the rest.

with ranked as (
  select
    id,
    row_number() over (
      partition by semester_id
      order by updated_at desc, position desc, created_at desc, id
    ) as rn
  from public.midterms
  where is_active
)
update public.midterms as midterm
set is_active = false
from ranked
where midterm.id = ranked.id
  and ranked.rn > 1;

-- A current midterm with no subjects would expose the whole class catalog.
update public.midterms as midterm
set is_active = false
where midterm.is_active
  and not exists (
    select 1
    from public.midterm_subjects as scope
    where scope.midterm_id = midterm.id
  );

notify pgrst, 'reload schema';
