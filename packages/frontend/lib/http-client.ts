import type { AuthSession } from 'app-domain';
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

let refreshInFlight: Promise<AuthSession | null> | null = null;

/**
 * Refreshes once for concurrent 401s. The refresh call bypasses the HTTP
 * client so a failed refresh can never recurse.
 */
async function refreshAccessToken(): Promise<AuthSession | null> {
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      const refreshToken = await authAdapter.getRefreshToken();
      if (!refreshToken) return null;

      try {
        const response = await fetch(`${baseUrl}/auth/refresh`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken }),
        });
        if (!response.ok) {
          await authAdapter.clear();
          return null;
        }
        const payload = await response.json();
        const session = payload?.data?.session as AuthSession | undefined;
        if (!session?.accessToken) {
          await authAdapter.clear();
          return null;
        }
        await authAdapter.updateSession(session);
        return session;
      } catch {
        return null;
      }
    })().finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

/** Shared fetch: applies the Bearer token and timeout, but never parses a body. */
async function executeRequest(
  endpoint: string,
  options: InternalRequestOptions,
  token: string | null,
): Promise<Response> {
  const headers: Record<string, string> = {};
  const isForm = typeof FormData !== 'undefined' && options.body instanceof FormData;
  if (options.body !== undefined && !isForm) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  if (!token) {
    const enrollmentCode = getEnrollmentCode();
    if (enrollmentCode) headers[ENROLLMENT_CODE_HEADER] = enrollmentCode;
  }
  if (options.headers) Object.assign(headers, options.headers);

  // Never let a stalled request leave a view spinning forever: surface it as
  // an error so the UI can show its unavailable state instead of loading.
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 30_000);

  try {
    return await fetch(`${baseUrl}${endpoint}`, {
      method: options.method ?? 'GET',
      headers,
      signal: controller.signal,
      body:
        options.body === undefined
          ? undefined
          : isForm
            ? (options.body as FormData)
            : JSON.stringify(options.body),
    });
  } catch (error) {
    const timedOut = controller.signal.aborted;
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
  }
}

/** Refresh-and-retry once, exactly like JSON requests, for any authenticated call. */
async function authorizedFetch(
  endpoint: string,
  options: InternalRequestOptions,
): Promise<Response> {
  const useAuth = options.auth !== false;
  let token = useAuth ? await authAdapter.getToken() : null;
  let response = await executeRequest(endpoint, options, token);

  // A guest's code can be revoked between requests. Surface that once so the
  // app can ask for a new code instead of showing empty class content forever.
  if (response.status === 403 && !token && getEnrollmentCode()) {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event(ENROLLMENT_INVALID_EVENT));
    }
  }

  if (response.status === 401 && useAuth) {
    const session = await refreshAccessToken();
    if (session) {
      token = session.accessToken;
      response = await executeRequest(endpoint, options, token);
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
