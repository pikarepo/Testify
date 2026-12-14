import { describe, expect, test } from 'bun:test';
import { HttpError } from './http-error';
import { createQueryClient } from './query-client';

type RetryFn = (failureCount: number, error: unknown) => boolean;

function retry(): RetryFn {
  const retryOption = createQueryClient().getDefaultOptions().queries?.retry;
  if (typeof retryOption !== 'function') throw new Error('query retry is not a function');
  return retryOption as RetryFn;
}

function delay(): (attemptIndex: number, error: unknown) => number {
  const delayOption = createQueryClient().getDefaultOptions().queries?.retryDelay;
  if (typeof delayOption !== 'function') throw new Error('query retryDelay is not a function');
  return delayOption as (attemptIndex: number, error: unknown) => number;
}

describe('query client defaults', () => {
  test('does not retry aborted requests', () => {
    const shouldRetry = retry();
    expect(shouldRetry(0, new HttpError(499, 'REQUEST_ABORTED', 'cancelled'))).toBe(false);
  });

  test('does not retry client errors, but does retry network and server errors', () => {
    const shouldRetry = retry();

    expect(shouldRetry(0, new HttpError(401, 'UNAUTHORIZED', 'nope'))).toBe(false);
    expect(shouldRetry(0, new HttpError(403, 'FORBIDDEN', 'nope'))).toBe(false);
    expect(shouldRetry(0, new HttpError(422, 'VALIDATION_ERROR', 'nope'))).toBe(false);

    expect(shouldRetry(0, new HttpError(0, 'NETWORK_ERROR', 'offline'))).toBe(true);
    expect(shouldRetry(0, new HttpError(500, 'INTERNAL_ERROR', 'boom'))).toBe(true);
    expect(shouldRetry(0, new HttpError(503, 'SERVER_ERROR', 'down'))).toBe(true);
  });

  test('caps retries at two extra attempts', () => {
    const shouldRetry = retry();

    expect(shouldRetry(1, new Error('anything'))).toBe(true);
    expect(shouldRetry(2, new Error('anything'))).toBe(false);
  });

  test('never retries mutations', () => {
    const mutationRetry = createQueryClient().getDefaultOptions().mutations?.retry;
    expect(mutationRetry).toBe(false);
  });

  test('backs off exponentially with bounded jitter', () => {
    const retryDelay = delay();

    for (const attempt of [0, 1, 2, 3, 4, 10]) {
      const value = retryDelay(attempt, new Error('anything'));
      const base = Math.min(1000 * 2 ** attempt, 15_000);
      expect(value).toBeGreaterThanOrEqual(base);
      expect(value).toBeLessThanOrEqual(base + 250);
    }
  });

  test('does not retry a rate-limited request', () => {
    const shouldRetry = retry();
    expect(shouldRetry(0, new HttpError(429, 'RATE_LIMITED', 'slow down'))).toBe(false);
  });

  test('waits for the server-provided Retry-After delay', () => {
    const retryDelay = delay();

    expect(retryDelay(0, new HttpError(503, 'SERVER_ERROR', 'busy', undefined, 5_000))).toBe(5_000);
    // A server cannot make the client wait longer than the bounded maximum.
    expect(retryDelay(0, new HttpError(503, 'SERVER_ERROR', 'busy', undefined, 600_000))).toBe(
      30_000,
    );
  });

  test('each client is independent', () => {
    const a = createQueryClient();
    const b = createQueryClient();
    a.setQueryData(['x'], 1);

    expect(b.getQueryData(['x'])).toBeUndefined();
  });
});
