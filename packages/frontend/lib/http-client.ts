import type { AuthSession } from 'app-domain';
import { authAdapter } from '../adapters/auth';
import { HttpError } from './http-error';

const envBaseUrl =
  typeof process !== 'undefined' ? process.env?.NEXT_PUBLIC_API_URL : undefined;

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
}

interface InternalRequestOptions extends HttpRequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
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

async function request<T>(endpoint: string, options: InternalRequestOptions = {}): Promise<T> {
  const useAuth = options.auth !== false;

  const execute = async (token: string | null): Promise<Response> => {
    const headers: Record<string, string> = {};
    const isForm = typeof FormData !== 'undefined' && options.body instanceof FormData;
    if (options.body !== undefined && !isForm) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = `Bearer ${token}`;
    if (options.headers) Object.assign(headers, options.headers);

    // Never let a stalled request leave a view spinning forever: surface it as
    // an error so the UI can show its unavailable state instead of loading.
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30_000);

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
  };

  let token = useAuth ? await authAdapter.getToken() : null;
  let response = await execute(token);

  if (response.status === 401 && useAuth) {
    const session = await refreshAccessToken();
    if (session) {
      token = session.accessToken;
      response = await execute(token);
    }
  }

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
};
