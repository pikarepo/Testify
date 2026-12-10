import { authAdapter } from '../adapters/auth';
import { HttpError } from './http-error';

const envBaseUrl = typeof process !== 'undefined' ? process.env?.NEXT_PUBLIC_API_URL : undefined;

let baseUrl = envBaseUrl && envBaseUrl.trim() ? envBaseUrl.replace(/\/$/, '') : '/api';

/** Point the SDK at the API. Defaults to same-origin `/api`. */
export function configureApiBaseUrl(url: string): void {
  baseUrl = url.replace(/\/$/, '');
}

export function getApiBaseUrl(): string {
  return baseUrl;
}

export interface HttpRequestOptions {
  headers?: Record<string, string>;
  /** Set to false for public/auth bootstrap calls (sign in, sign up, practice). */
  auth?: boolean;
  /** Override the default 30s abort timeout (large file downloads need longer). */
  timeoutMs?: number;
  /**
   * Caller-owned cancellation, typically the `signal` React Query hands to a
   * query function. Aborting it rejects with a `REQUEST_ABORTED` HttpError so
   * abandoned mobile navigations stop consuming a limited connection and are
   * never retried.
   */
  signal?: AbortSignal;
}

interface InternalRequestOptions extends HttpRequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
}

/** Header the API accepts as proof of guest class enrollment. */
export const ENROLLMENT_CODE_HEADER = 'X-Class-Enrollment-Code';

/** Fired when the API rejects a stored guest class code (revoked/expired). */
export const ENROLLMENT_INVALID_EVENT = 'go-quiz:enrollment-invalid';

let enrollmentCodeProvider: (() => string | null | undefined) | null = null;

/**
 * In-process subscribers for a revoked guest code. Native has no DOM event
 * bus that works reliably, so this set is the primary channel and the window
 * event (web) is only a mirror.
 */
const enrollmentInvalidListeners = new Set<() => void>();

export function subscribeEnrollmentInvalid(listener: () => void): () => void {
  enrollmentInvalidListeners.add(listener);
  return () => {
    enrollmentInvalidListeners.delete(listener);
  };
}

function emitEnrollmentInvalid(): void {
  for (const listener of enrollmentInvalidListeners) listener();
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new Event(ENROLLMENT_INVALID_EVENT));
  }
}

/**
 * Guest students are authorized per request with their verified enrollment
 * code. The header is only added when no bearer token is attached, so a signed
 * in student's server-side class always wins.
 */
export function configureEnrollmentCodeProvider(
  provider: (() => string | null | undefined) | null,
): void {
  enrollmentCodeProvider = provider;
}

export function getEnrollmentCode(): string | null {
  try {
    return enrollmentCodeProvider?.()?.trim() || null;
  } catch {
    return null;
  }
}

/** Shared fetch: cookies provide auth and the timeout guards stalled requests. */
async function executeRequest(
  endpoint: string,
  options: InternalRequestOptions,
): Promise<Response> {
  const headers: Record<string, string> = {};
  const isForm = typeof FormData !== 'undefined' && options.body instanceof FormData;
  if (options.body !== undefined && !isForm) headers['Content-Type'] = 'application/json';

  // Native/mobile clients may store a bearer session token (no shared cookie jar).
  const getAccessToken = (authAdapter as { getAccessToken?: () => Promise<string | null> })
    .getAccessToken;
  if (options.auth !== false && typeof getAccessToken === 'function') {
    try {
      const token = await getAccessToken.call(authAdapter);
      if (token) headers.Authorization = `Bearer ${token}`;
    } catch {
      // Ignore token read failures and fall back to cookie/guest auth.
    }
  }

  if (!authAdapter.isSignedIn()) {
    const enrollmentCode = getEnrollmentCode();
    if (enrollmentCode) headers[ENROLLMENT_CODE_HEADER] = enrollmentCode;
  }
  if (options.headers) Object.assign(headers, options.headers);

  // Never let a stalled request leave a view spinning forever: surface it as
  // an error so the UI can show its unavailable state instead of loading.
  const controller = new AbortController();
  let timedOut = false;
  const timeout = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, options.timeoutMs ?? 30_000);

  const callerSignal = options.signal;
  const abortFromCaller = () => controller.abort();
  if (callerSignal) {
    if (callerSignal.aborted) controller.abort();
    else callerSignal.addEventListener('abort', abortFromCaller, { once: true });
  }

  try {
    return await fetch(`${baseUrl}${endpoint}`, {
      method: options.method ?? 'GET',
      headers,
      credentials: 'include',
      signal: controller.signal,
      body:
        options.body === undefined
          ? undefined
          : isForm
            ? (options.body as FormData)
            : JSON.stringify(options.body),
    });
  } catch (error) {
    if (callerSignal?.aborted) {
      throw new HttpError(499, 'REQUEST_ABORTED', 'Request cancelled');
    }
    throw new HttpError(
      0,
      'NETWORK_ERROR',
      timedOut
        ? 'The server took too long to respond. Please try again.'
        : error instanceof Error
          ? error.message
          : 'Network request failed',
    );
  } finally {
    clearTimeout(timeout);
    callerSignal?.removeEventListener('abort', abortFromCaller);
  }
}

// Token captured when the request was sent. A 401 only clears the session
// when the stored token is still that same token — a request that raced a
// fresh Google sign-in (sent with the old/no token, resolving after
// setSession stored the new one) must not wipe the session it just made.
// Previously any 401 cleared everything, so right after sign-in the first
// /auth/me refetch could bounce the user straight back to login.
/** Cookie-authenticated request. A same-token 401 clears the cached profile; no retry. */
async function authorizedFetch(
  endpoint: string,
  options: InternalRequestOptions,
): Promise<Response> {
  const useAuth = options.auth !== false;
  let sessionTokenAtSend: string | null = null;
  if (useAuth) {
    try {
      const getAccessToken = (authAdapter as { getAccessToken?: () => Promise<string | null> })
        .getAccessToken;
      if (typeof getAccessToken === 'function')
        sessionTokenAtSend = await getAccessToken.call(authAdapter);
    } catch {
      // The request itself will fall back to cookie auth.
    }
  }
  const response = await executeRequest(endpoint, options);

  // A guest's code can be revoked between requests. Surface that once so the
  // app can ask for a new code instead of showing empty class content forever.
  if (response.status === 403 && !authAdapter.isSignedIn() && getEnrollmentCode()) {
    emitEnrollmentInvalid();
  }

  if (response.status === 401 && useAuth) {
    let currentToken: string | null = null;
    try {
      const getAccessToken = (authAdapter as { getAccessToken?: () => Promise<string | null> })
        .getAccessToken;
      if (typeof getAccessToken === 'function')
        currentToken = await getAccessToken.call(authAdapter);
    } catch {
      currentToken = null;
    }
    // Only clear when the token has not changed since this request was sent
    // (web cookie sessions have no bearer token: null === null still clears).
    if (currentToken === sessionTokenAtSend) {
      await authAdapter.clear();
    }
  }
  return response;
}

async function request<T>(endpoint: string, options: InternalRequestOptions = {}): Promise<T> {
  const response = await authorizedFetch(endpoint, options);

  if (response.status === 204 || response.status === 205) {
    return null as T;
  }

  const text = await response.text();
  if (!text.trim()) {
    if (!response.ok) {
      throw new HttpError(response.status, 'SERVER_ERROR', `HTTP Error ${response.status}`);
    }
    return null as T;
  }

  let payload: any;
  try {
    payload = JSON.parse(text);
  } catch {
    throw new HttpError(response.status, 'INVALID_JSON', 'Server returned an unparseable response');
  }

  if (!response.ok || payload.success === false) {
    const error = payload.error ?? {};
    throw new HttpError(
      response.status,
      error.code ?? 'INTERNAL_ERROR',
      error.message ?? 'An unexpected error occurred',
      error.issues,
    );
  }

  if (payload.meta !== undefined) {
    return { data: payload.data, meta: payload.meta } as T;
  }

  return (payload.data !== undefined ? payload.data : payload) as T;
}

/** Binary responses (file downloads): no JSON parsing, same auth/refresh flow. */
async function requestBlob(endpoint: string, options: HttpRequestOptions = {}): Promise<Blob> {
  const response = await authorizedFetch(endpoint, { ...options, method: 'GET' });
  if (!response.ok) {
    let error: { code?: string; message?: string } = {};
    const text = await response.text().catch(() => '');
    if (text) {
      try {
        error = (JSON.parse(text) as { error?: typeof error })?.error ?? {};
      } catch {
        // Non-JSON error bodies still surface as a normal HTTP error.
      }
    }
    throw new HttpError(
      response.status,
      error.code ?? 'INTERNAL_ERROR',
      error.message ?? `HTTP Error ${response.status}`,
    );
  }
  return response.blob();
}

export const http = {
  get: <T>(url: string, options?: HttpRequestOptions) =>
    request<T>(url, { ...options, method: 'GET' }),

  post: <T>(url: string, body?: unknown, options?: HttpRequestOptions) =>
    request<T>(url, { ...options, method: 'POST', body }),

  patch: <T>(url: string, body?: unknown, options?: HttpRequestOptions) =>
    request<T>(url, { ...options, method: 'PATCH', body }),

  put: <T>(url: string, body?: unknown, options?: HttpRequestOptions) =>
    request<T>(url, { ...options, method: 'PUT', body }),

  delete: <T>(url: string, body?: unknown, options?: HttpRequestOptions) =>
    request<T>(url, { ...options, method: 'DELETE', body }),

  upload: <T>(url: string, body: FormData, options?: HttpRequestOptions) =>
    request<T>(url, { ...options, method: 'POST', body }),

  /** Authenticated binary download; errors go through HttpError like other calls. */
  download: (url: string, options?: HttpRequestOptions) =>
    requestBlob(url, { ...options, timeoutMs: options?.timeoutMs ?? 120_000 }),
};
