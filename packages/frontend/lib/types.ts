/**
 * Matches `BaseController.paginationOf` in apps/api. The HTTP client unwraps
 * `{ success, data, meta }` into `{ data, meta }`.
 */
export interface ApiPaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
}

export interface PaginatedResponse<T> {
  data: T[];
  meta: ApiPaginationMeta;
}
