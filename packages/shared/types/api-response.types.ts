export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
}

export interface ApiIssue {
  field: string;
  message: string;
}

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
}

export interface ApiPaginatedResponse<T> {
  success: true;
  data: T[];
  meta: PaginationMeta;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    issues?: ApiIssue[];
    stack?: string;
  };
}

export type ApiEnvelope<T> = ApiSuccessResponse<T> | ApiErrorResponse;
export type ApiPaginatedEnvelope<T> = ApiPaginatedResponse<T> | ApiErrorResponse;
