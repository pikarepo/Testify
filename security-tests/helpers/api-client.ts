import { target } from '../config/target';
import type { TestIdentity } from '../config/test-identities';
import { metrics, recordHttpRequest } from './metrics';
import { RequestBudget } from './request-budget';
import { recordThrottledRequest } from './test-context';

export type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE' | 'OPTIONS' | 'HEAD';

export type ApiResponse = {
  status: number;
  ok: boolean;
  headers: Headers;
  text: string;
  data: unknown;
  durationMs: number;
};

export type ApiRequestOptions = {
  identity?: TestIdentity;
  headers?: Record<string, string>;
  body?: unknown;
  rawBody?: BodyInit;
  contentType?: string;
  timeoutMs?: number;
  redirect?: RequestRedirect;
};

const budget = new RequestBudget(
  metrics.requestBudget,
  metrics.concurrency,
  metrics.requestDelayMs,
);

function readMaxRequests(): number {
  const raw = process.env.SECURITY_TEST_MAX_REQUESTS?.trim();
  const parsed = raw ? Number.parseInt(raw, 10) : 800;

  if (!Number.isFinite(parsed) || parsed < 1) {
    return 800;
  }

  return parsed;
}

function parseJson(text: string): unknown {
  if (text.trim().length === 0) {
    return null;
  }

  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

function parseRetryAfterMs(value: string | null): number {
  if (!value) {
    return 0;
  }

  const seconds = Number.parseInt(value, 10);
  if (Number.isFinite(seconds) && seconds > 0) {
    return Math.min(seconds * 1000, metrics.maxRetryAfterMs);
  }

  return 0;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export class ApiClient {
  private requestCount = 0;
  private readonly maxRequests: number;

  constructor(maxRequests = readMaxRequests()) {
    this.maxRequests = maxRequests;
  }

  getRequestCount(): number {
    return this.requestCount;
  }

  async request(
    method: HttpMethod,
    path: string,
    options: ApiRequestOptions = {},
  ): Promise<ApiResponse> {
    return budget.schedule(async () => {
      budget.reserveRequest();
      this.requestCount += 1;

      if (this.requestCount > this.maxRequests) {
        throw new Error(`Request budget exceeded (${this.maxRequests}).`);
      }

      const url =
        path.startsWith('http://') || path.startsWith('https://')
          ? path
          : `${target.baseUrl}${path.startsWith('/') ? path : `/${path}`}`;
      const headers: Record<string, string> = { Accept: 'application/json' };

      if (options.identity) {
        Object.assign(headers, options.identity.headers);
      }

      if (options.headers) {
        Object.assign(headers, options.headers);
      }

      let body: BodyInit | undefined;

      if (options.rawBody !== undefined) {
        body = options.rawBody;

        if (options.contentType) {
          headers['Content-Type'] = options.contentType;
        }
      } else if (options.body !== undefined) {
        if (options.body instanceof FormData) {
          body = options.body;
        } else {
          headers['Content-Type'] = options.contentType ?? 'application/json';
          body = JSON.stringify(options.body);
        }
      }

      const startedAt = performance.now();

      let response: Response;

      try {
        response = await fetch(url, {
          method,
          headers,
          body,
          redirect: options.redirect ?? 'follow',
          signal: AbortSignal.timeout(options.timeoutMs ?? 15_000),
        });
      } catch (error) {
        metrics.failedConnections += 1;
        const message = error instanceof Error ? error.message : String(error);
        throw new Error(`Request failed: ${method} ${path}: ${message}`);
      }

      const text = await response.text();
      const durationMs = Math.round(performance.now() - startedAt);

      const throttled = response.status === 429;

      if (throttled) {
        recordThrottledRequest();
        budget.markThrottled();
        metrics.throttledRequests += 1;

        const retryAfterMs = parseRetryAfterMs(response.headers.get('Retry-After'));

        if (retryAfterMs > 0) {
          budget.markRetry();
          metrics.retries += 1;
          await sleep(retryAfterMs);
        }
      }

      recordHttpRequest({
        method,
        path,
        identity: options.identity ?? null,
        throttled,
      });

      return {
        status: response.status,
        ok: response.ok,
        headers: response.headers,
        text,
        data: parseJson(text),
        durationMs,
      };
    });
  }

  get(
    path: string,
    options: Omit<ApiRequestOptions, 'body' | 'rawBody'> = {},
  ): Promise<ApiResponse> {
    return this.request('GET', path, options);
  }

  post(
    path: string,
    body?: unknown,
    options: Omit<ApiRequestOptions, 'body' | 'rawBody'> = {},
  ): Promise<ApiResponse> {
    return this.request('POST', path, { ...options, body });
  }

  patch(
    path: string,
    body?: unknown,
    options: Omit<ApiRequestOptions, 'body' | 'rawBody'> = {},
  ): Promise<ApiResponse> {
    return this.request('PATCH', path, { ...options, body });
  }

  put(
    path: string,
    body?: unknown,
    options: Omit<ApiRequestOptions, 'body' | 'rawBody'> = {},
  ): Promise<ApiResponse> {
    return this.request('PUT', path, { ...options, body });
  }

  delete(
    path: string,
    body?: unknown,
    options: Omit<ApiRequestOptions, 'body' | 'rawBody'> = {},
  ): Promise<ApiResponse> {
    return this.request('DELETE', path, { ...options, body });
  }
}

export const api = new ApiClient();
