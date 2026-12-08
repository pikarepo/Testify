import { check } from 'k6';

/**
 * Journey steps return request results; this collapses them into one boolean
 * without treating a skipped (null) step as a failure.
 */
export function allPassed(
  ...results: Array<boolean | { passed?: boolean } | null | undefined>
): boolean {
  return results.every((result) => {
    if (result === null || result === undefined) return true;
    if (typeof result === 'object') return result.passed !== false;
    return result !== false;
  });
}

export function expectArray(value: unknown, name: string): boolean {
  return check(value, { [name]: (candidate) => Array.isArray(candidate) });
}

export function expectObject(value: unknown, name: string): boolean {
  return check(value, {
    [name]: (candidate) => candidate !== null && typeof candidate === 'object',
  });
}

export function expectTruthy(value: unknown, name: string): boolean {
  return check(value, { [name]: (candidate) => Boolean(candidate) });
}

interface HeaderCarrier {
  headers?: Record<string, string>;
}

/** k6 header objects preserve the server's casing; compare case-insensitively. */
export function headerValue(
  response: HeaderCarrier | null | undefined,
  name: string,
): string | null {
  const headers = response?.headers ?? {};
  const wanted = String(name).toLowerCase();

  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === wanted) return headers[key] ?? null;
  }

  return null;
}
