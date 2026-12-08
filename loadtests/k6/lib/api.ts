import { check } from 'k6';
import type { Params, RefinedResponse, ResponseType } from 'k6/http';
import http from 'k6/http';
import { envConfig } from '../config/environments.ts';
import type { Session } from './dataset.ts';
import { apiErrors, endpointDuration, rateLimited, unexpectedStatus } from './metrics.ts';

/** Header the API accepts as proof of a guest class enrollment. */
export const ENROLLMENT_CODE_HEADER = 'X-Class-Enrollment-Code';

const UUID_PATTERN = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
export type HttpResponse = RefinedResponse<ResponseType>;

export interface ApiEnvelope {
  success?: boolean;
  data?: unknown;
  meta?: unknown;
  error?: { code?: string; message?: string };
}

export interface ApiResult<T = unknown> {
  response: HttpResponse;
  payload: ApiEnvelope | null;
  data: T | null;
  meta: unknown;
  status: number;
  passed: boolean;
}

export interface RequestOptions {
  body?: unknown;
  session?: Session;
  guestCode?: string;
  expectedStatus?: number[];
  tags?: Record<string, string>;
  headers?: Record<string, string>;
  timeout?: string;
  /** Metric label override; defaults to the normalized path. */
  name?: string;
  /** Set false for endpoints that do not return `{ success, data }`. */
  checkEnvelope?: boolean;
}

/**
 * Collapse id-bearing paths so metric cardinality stays bounded and thresholds
 * can target one route: /api/attempts/<uuid>/submit -> /api/attempts/_id/submit
 */
export function normalizeEndpoint(path: string): string {
  return path.split('?')[0].replace(UUID_PATTERN, '_id');
}

function expectedStatuses(statuses: number[]) {
  // Available since k6 0.42; keeps expected 4xx out of http_req_failed.
  if (typeof http.expectedStatuses !== 'function') return undefined;
  return http.expectedStatuses(...statuses);
}

function parseJson(text: string | ArrayBuffer | null): ApiEnvelope | null {
  if (!text || typeof text !== 'string') return null;
  try {
    return JSON.parse(text) as ApiEnvelope;
  } catch {
    return null;
  }
}

function buildHeaders(options: RequestOptions): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    Origin: envConfig.origin,
  };

  if (options.session?.cookie) headers.Cookie = options.session.cookie;
  if (options.guestCode) headers[ENROLLMENT_CODE_HEADER] = options.guestCode;
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (options.headers) Object.assign(headers, options.headers);

  return headers;
}

/**
 * One request helper for every JSON endpoint.
 */
export function request<T = unknown>(
  method: HttpMethod,
  url: string,
  options: RequestOptions = {},
): ApiResult<T> {
  const path = url.startsWith(envConfig.apiBaseUrl) ? url.slice(envConfig.apiBaseUrl.length) : url;

  // Hard read-only switch. This is the last line of defence: even if a journey
  // is added later, READ_ONLY=true can never send a mutating request.
  if (envConfig.readOnly && method !== 'GET') {
    throw new Error(`READ_ONLY=true blocked ${method} ${path}`);
  }

  const endpoint = normalizeEndpoint(path);
  const name = options.name || endpoint;
  const expected = options.expectedStatus || [200];

  const params: Params = {
    headers: buildHeaders(options),
    timeout: options.timeout || envConfig.timeout,
    tags: { endpoint, name, ...options.tags },
  };

  const callback = expectedStatuses(expected);
  if (callback) params.responseCallback = callback;

  const response =
    method === 'GET'
      ? http.get(url, params)
      : http.request(
          method,
          url,
          options.body === undefined ? null : JSON.stringify(options.body),
          params,
        );

  const payload = parseJson(response.body);
  const statusOk = expected.includes(response.status);
  const envelopeOk =
    options.checkEnvelope === false || payload === null || payload.success !== false;

  const passed = check(
    response,
    {
      [`${method} ${name} -> ${expected.join('|')}`]: () => statusOk,
      [`${method} ${name} envelope`]: () => envelopeOk,
    },
    { endpoint, ...options.tags },
  );

  endpointDuration.add(response.timings.duration, { endpoint });
  if (!statusOk) unexpectedStatus.add(1, { endpoint, status: String(response.status) });
  if (response.status === 429) rateLimited.add(1, { endpoint });
  if (response.status >= 500) apiErrors.add(1, { endpoint, status: String(response.status) });

  return {
    response,
    payload,
    data: (payload && payload.data !== undefined ? payload.data : null) as T | null,
    meta: payload && payload.meta !== undefined ? payload.meta : null,
    status: response.status,
    passed,
  };
}

export function apiUrl(path: string): string {
  return `${envConfig.apiBaseUrl}${path}`;
}

export function get<T = unknown>(path: string, options: RequestOptions = {}): ApiResult<T> {
  return request<T>('GET', apiUrl(path), options);
}

export function post<T = unknown>(
  path: string,
  body: unknown,
  options: RequestOptions = {},
): ApiResult<T> {
  return request<T>('POST', apiUrl(path), { ...options, body });
}

export function put<T = unknown>(
  path: string,
  body: unknown,
  options: RequestOptions = {},
): ApiResult<T> {
  return request<T>('PUT', apiUrl(path), { ...options, body });
}

export function patch<T = unknown>(
  path: string,
  body: unknown,
  options: RequestOptions = {},
): ApiResult<T> {
  return request<T>('PATCH', apiUrl(path), { ...options, body });
}

export function del<T = unknown>(path: string, options: RequestOptions = {}): ApiResult<T> {
  return request<T>('DELETE', apiUrl(path), options);
}

/**
 * Binary/HTML/CSV responses: no JSON parsing or envelope checks, but the same
 * cookie/guest headers and expected-status bookkeeping.
 */
export function rawGet(
  url: string,
  options: RequestOptions & { endpoint?: string } = {},
): { response: HttpResponse; status: number; passed: boolean } {
  const expected = options.expectedStatus || [200];
  const endpoint = options.endpoint || normalizeEndpoint(url);
  const params: Params = {
    headers: buildHeaders(options),
    timeout: options.timeout || envConfig.timeout,
    tags: { endpoint, name: options.name || url, ...options.tags },
  };

  const callback = expectedStatuses(expected);
  if (callback) params.responseCallback = callback;

  // Accept either a full URL (webGet) or a path (callers that forget to
  // prefix the API origin) so a missing origin cannot turn into a request
  // with an empty protocol scheme.
  const target = /^https?:\/\//.test(url) ? url : apiUrl(url);

  const response = http.get(target, params);
  const statusOk = expected.includes(response.status);
  const passed = check(response, {
    [`GET ${options.name || url} -> ${expected.join('|')}`]: () => statusOk,
  });

  if (!statusOk) unexpectedStatus.add(1, { endpoint, status: String(response.status) });
  if (response.status >= 500) apiErrors.add(1, { endpoint, status: String(response.status) });

  return { response, status: response.status, passed };
}

export function webGet(
  path: string,
  options: RequestOptions & { endpoint?: string } = {},
): { response: HttpResponse; status: number; passed: boolean } {
  return rawGet(`${envConfig.webBaseUrl}${path}`, { name: `web ${path}`, ...options });
}
