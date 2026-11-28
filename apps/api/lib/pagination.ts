/**
 * Hard cap for reads that intentionally load a whole table into memory
 * (analytics aggregation, admin user lists, attempt history). API list
 * endpoints should use explicit, smaller `limit`/`offset` values from their
 * query schemas; this constant is the last line of defence against an
 * unbounded scan taking the process down as data grows.
 */
export const MAX_LIST_ROWS = 20_000;
