import type { ApiIssue, tokenType, urlInputType } from 'app-shared';
import { authAdapter } from '../adapters/auth';
import { HttpError } from './http-error';

const envBaseUrl = typeof process !== 'undefined' ? process.env?.NEXT_PUBLIC_API_URL : undefined;

let baseUrl = envBaseUrl?.trim() ? envBaseUrl.replace(/\/$/, '') : '/api';

/** Point the SDK at the API. Defaults to same-origin `/api`. */
export function configureApiBaseUrl(url: urlInputType): void {
  baseUrl = url.replace(/\/$/, '');
}

export function getApiBaseUrl(): string {
  return baseUrl;
}

export type UploadProgressHandler = (loaded: number, total: number) => void;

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
  /** Upload progress for FormData requests in browsers (uses XHR when set). */
  onProgress?: UploadProgressHandler;
}

interface InternalRequestOptions extends HttpRequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  /** Token captured once by `authorizedFetch`; used for the header and 401 check. */
  accessToken?: tokenType | null;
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

/**
 * `Retry-After` may be a number of seconds or an HTTP date. Returns a bounded
 * wait in milliseconds, or undefined when the header is absent or unusable.
 */
function parseRetryAfter(response: Response): number | undefined {
  const header = response.headers?.get?.('retry-after')?.trim();
  if (!header) return undefined;

  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.round(seconds * 1000);

  const date = Date.parse(header);
  if (Number.isNaN(date)) return undefined;
  return Math.max(0, date - Date.now());
}

/** Shared fetch: cookies provide auth and the timeout guards stalled requests. */
async function executeRequest(
  endpoint: string,
  options: InternalRequestOptions,
): Promise<Response> {
  const isForm = typeof FormData !== 'undefined' && options.body instanceof FormData;
  const headers = buildRequestHeaders(options);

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

function buildRequestHeaders(options: InternalRequestOptions): Record<string, string> {
  const headers: Record<string, string> = {};
  const isForm = typeof FormData !== 'undefined' && options.body instanceof FormData;
  if (options.body !== undefined && !isForm) headers['Content-Type'] = 'application/json';
  // Native/mobile clients may store a bearer session token (no shared cookie jar).
  if (options.accessToken) headers.Authorization = `Bearer ${options.accessToken}`;
  if (options.auth !== false && !authAdapter.isSignedIn()) {
    const enrollmentCode = getEnrollmentCode();
    if (enrollmentCode) headers[ENROLLMENT_CODE_HEADER] = enrollmentCode;
  }
  if (options.headers) Object.assign(headers, options.headers);
  return headers;
}

async function resolveSessionToken(): Promise<string | null> {
  try {
    const getAccessToken = (authAdapter as { getAccessToken?: () => Promise<string | null> })
      .getAccessToken;
    if (typeof getAccessToken === 'function') {
      return await getAccessToken.call(authAdapter);
    }
  } catch {
    // The request itself will fall back to cookie auth.
  }
  return null;
}

// Token captured when the request was sent. A 401 only clears the session
// when the stored token is still that same token — a request that raced a
// fresh Google sign-in (sent with the old/no token, resolving after
// setSession stored the new one) must not wipe the session it just made.
async function readErrorCode(response: Response): Promise<string | null> {
  try {
    const payload: unknown = await response.clone().json();
    if (!payload || typeof payload !== 'object') return null;
    const error = (payload as { error?: unknown }).error;
    if (!error || typeof error !== 'object') return null;
    const code = (error as { code?: unknown }).code;
    return typeof code === 'string' ? code : null;
  } catch {
    return null;
  }
}

async function applyAuthSignals(
  response: Response,
  options: InternalRequestOptions,
  sessionTokenAtSend: string | null,
): Promise<void> {
  const useAuth = options.auth !== false;
  // A guest's code can be revoked between requests. Surface that once so the
  // app can ask for a new code instead of showing empty class content forever.
  // An unrelated 403 (for example a wrong assignment password) must not wipe it.
  if (useAuth && response.status === 403 && !authAdapter.isSignedIn() && getEnrollmentCode()) {
    const errorCode = await readErrorCode(response);
    if (errorCode === 'ENROLLMENT_CODE_INVALID') emitEnrollmentInvalid();
  }
  if (response.status === 401 && useAuth) {
    const currentToken = await resolveSessionToken();
    // Only clear when the token has not changed since this request was sent
    // (web cookie sessions have no bearer token: null === null still clears).
    if (currentToken === sessionTokenAtSend) {
      await authAdapter.clear();
    }
  }
}

/** Cookie-authenticated request. A same-token 401 clears the cached profile; no retry. */
async function authorizedFetch(
  endpoint: string,
  options: InternalRequestOptions,
): Promise<Response> {
  const sessionTokenAtSend = options.auth === false ? null : await resolveSessionToken();
  const response = await executeRequest(endpoint, {
    ...options,
    accessToken: sessionTokenAtSend,
  });
  await applyAuthSignals(response, options, sessionTokenAtSend);
  return response;
}

/** XHR transport for uploads so browsers can report upload progress. */
async function executeProgressUpload(
  endpoint: string,
  options: InternalRequestOptions,
): Promise<Response> {
  if (!(options.body instanceof FormData)) {
    throw new Error('Progress uploads require FormData.');
  }
  const body = options.body;
  const sessionTokenAtSend = options.auth === false ? null : await resolveSessionToken();
  const headers = buildRequestHeaders({ ...options, accessToken: sessionTokenAtSend });
  const timeoutMs = options.timeoutMs ?? 120_000;

  let abortListener: (() => void) | null = null;
  try {
    const response = await new Promise<Response>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open(options.method ?? 'POST', `${baseUrl}${endpoint}`, true);
      xhr.withCredentials = true;
      xhr.timeout = timeoutMs;
      for (const [name, value] of Object.entries(headers)) xhr.setRequestHeader(name, value);

      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && event.total > 0) {
          options.onProgress?.(event.loaded, event.total);
        }
      };
      xhr.onload = () => {
        const responseHeaders = new Headers();
        const contentType = xhr.getResponseHeader('content-type');
        if (contentType) responseHeaders.set('content-type', contentType);
        const retryAfter = xhr.getResponseHeader('retry-after');
        if (retryAfter) responseHeaders.set('retry-after', retryAfter);
        resolve(new Response(xhr.responseText, { status: xhr.status, headers: responseHeaders }));
      };
      xhr.onerror = () => reject(new HttpError(0, 'NETWORK_ERROR', 'Network request failed'));
      xhr.ontimeout = () =>
        reject(
          new HttpError(
            0,
            'NETWORK_ERROR',
            'The server took too long to respond. Please try again.',
          ),
        );
      xhr.onabort = () => reject(new HttpError(499, 'REQUEST_ABORTED', 'Request cancelled'));

      if (options.signal) {
        if (options.signal.aborted) {
          reject(new HttpError(499, 'REQUEST_ABORTED', 'Request cancelled'));
          return;
        }
        abortListener = () => xhr.abort();
        options.signal.addEventListener('abort', abortListener, { once: true });
      }
      xhr.send(body);
    });
    await applyAuthSignals(response, options, sessionTokenAtSend);
    return response;
  } finally {
    if (options.signal && abortListener) {
      options.signal.removeEventListener('abort', abortListener);
    }
  }
}

async function parseResponse<T>(response: Response): Promise<T> {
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

  let payload: unknown;
  try {
    payload = JSON.parse(text);
  } catch {
    // An upstream proxy or gateway can answer with HTML. Keep the real status
    // instead of reporting a 200/502 body as a plain parse failure.
    if (!response.ok) {
      throw new HttpError(response.status, 'SERVER_ERROR', `HTTP Error ${response.status}`);
    }
    throw new HttpError(response.status, 'INVALID_JSON', 'Server returned an unparseable response');
  }

  // The API wraps results as `{ data, meta? }` or `{ success: false, error }`.
  // Treat anything else as a plain JSON body.
  const envelope =
    payload !== null && typeof payload === 'object' ? (payload as Record<string, unknown>) : null;

  if (!response.ok || (envelope !== null && 'success' in envelope && envelope.success === false)) {
    const error =
      envelope !== null && envelope.error !== null && typeof envelope.error === 'object'
        ? (envelope.error as { code?: string; message?: string; issues?: ApiIssue[] })
        : {};
    throw new HttpError(
      response.status,
      error.code ?? 'INTERNAL_ERROR',
      error.message ?? 'An unexpected error occurred',
      error.issues,
      parseRetryAfter(response),
    );
  }

  if (envelope !== null && envelope.meta !== undefined) {
    return { data: envelope.data, meta: envelope.meta } as T;
  }

  return (envelope !== null && envelope.data !== undefined ? envelope.data : payload) as T;
}

async function request<T>(endpoint: string, options: InternalRequestOptions = {}): Promise<T> {
  const useProgressUpload =
    typeof options.onProgress === 'function' &&
    typeof XMLHttpRequest !== 'undefined' &&
    typeof FormData !== 'undefined' &&
    options.body instanceof FormData;
  const response = useProgressUpload
    ? await executeProgressUpload(endpoint, options)
    : await authorizedFetch(endpoint, options);
  return parseResponse<T>(response);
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
      undefined,
      parseRetryAfter(response),
    );
  }
  return response.blob();
}

export const http = {
  get: <T>(url: urlInputType, options?: HttpRequestOptions) =>
    request<T>(url, { ...options, method: 'GET' }),

  post: <T>(url: urlInputType, body?: unknown, options?: HttpRequestOptions) =>
    request<T>(url, { ...options, method: 'POST', body }),

  patch: <T>(url: urlInputType, body?: unknown, options?: HttpRequestOptions) =>
    request<T>(url, { ...options, method: 'PATCH', body }),

  put: <T>(url: urlInputType, body?: unknown, options?: HttpRequestOptions) =>
    request<T>(url, { ...options, method: 'PUT', body }),

  delete: <T>(url: urlInputType, body?: unknown, options?: HttpRequestOptions) =>
    request<T>(url, { ...options, method: 'DELETE', body }),

  upload: <T>(url: urlInputType, body: FormData, options?: HttpRequestOptions) =>
    request<T>(url, { ...options, method: 'POST', body }),

  /** Authenticated binary download; errors go through HttpError like other calls. */
  download: (url: urlInputType, options?: HttpRequestOptions) =>
    requestBlob(url, { ...options, timeoutMs: options?.timeoutMs ?? 120_000 }),
};
