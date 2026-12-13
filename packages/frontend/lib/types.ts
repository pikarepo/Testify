import type { PaginationMeta } from 'app-shared';

/**
 * The HTTP client unwraps `{ success, data, meta }` into `{ data, meta }`.
 * The meta shape is the shared wire shape, not a second copy.
 */
export type ApiPaginationMeta = PaginationMeta;

export interface PaginatedResponse<T> {
  data: T[];
  meta: ApiPaginationMeta;
}
