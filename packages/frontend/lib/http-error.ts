import type { ApiIssue } from 'app-shared';

/**
 * The single error type that leaves the HTTP client. Mirrors the API's
 * `{ code, message, issues }` envelope so callers can branch on `code`
 * without handling the raw response.
 */
export class HttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly issues?: ApiIssue[],
    /** Server-provided wait before another attempt, from `Retry-After`. */
    public readonly retryAfterMs?: number,
  ) {
    super(message);
    this.name = 'HttpError';
  }

  /** True for the Zod validation shape — safe to render per field. */
  get isValidationError(): boolean {
    return this.code === 'VALIDATION_ERROR' && Boolean(this.issues?.length);
  }

  /** True when the request never reached the server. */
  get isNetworkError(): boolean {
    return this.code === 'NETWORK_ERROR';
  }

  /** True when the caller cancelled the request (navigation, unmount, filter change). */
  get isAbortError(): boolean {
    return this.code === 'REQUEST_ABORTED';
  }

  /** True when the session is missing or expired. */
  get isAuthError(): boolean {
    return this.status === 401 || this.code === 'UNAUTHORIZED';
  }

  /** True when the server asked the caller to slow down. */
  get isRateLimitError(): boolean {
    return this.status === 429 || this.code === 'RATE_LIMITED';
  }
}
