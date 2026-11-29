/**
 * Supabase/PostgREST caps a single response at 1000 rows (db-max-rows).
 * Reads that need a full set must page in smaller windows instead of asking
 * for one huge `.limit()`, which silently truncates without an error.
 */
export const DB_PAGE_SIZE = 500;

/** Hard cap for reads that intentionally load a whole table into memory. */
export const MAX_LIST_ROWS = 20_000;

/**
 * Loads all rows in bounded pages. `loadPage` must apply its own filters and
 * ordering and honour the supplied offset/limit.
 */
export async function fetchAllPages<T>(
  loadPage: (offset: number, limit: number) => Promise<T[]>,
  maxRows = MAX_LIST_ROWS,
): Promise<T[]> {
  const items: T[] = [];
  while (items.length < maxRows) {
    const limit = Math.min(DB_PAGE_SIZE, maxRows - items.length);
    const rows = await loadPage(items.length, limit);
    items.push(...rows);
    if (rows.length < limit) break;
  }
  return items;
}
