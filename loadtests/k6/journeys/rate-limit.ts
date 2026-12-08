import { check } from 'k6';
import { get } from '../lib/api.ts';
import { headerValue } from '../lib/checks.ts';
import { runJourney } from '../lib/journey.ts';

/**
 * Deliberately exceed the API bucket and assert the limiter's contract:
 * 429 + Retry-After + RateLimit-* headers + a RATE_LIMITED error envelope.
 *
 * This journey expects 429s, so the profile uses constant-arrival-rate and the
 * threshold requires `rate_limited_total > 0`. If the target runs with
 * RATE_LIMIT_ENABLED=false the test fails on purpose.
 */
export function rateLimitJourney(): boolean {
  return runJourney('rate-limit', () => {
    // `/api/catalog/classes` is public but still inside the `/api/*` bucket.
    const result = get('/api/catalog/classes', { expectedStatus: [200, 429] });

    if (result.status !== 429) return true; // bucket not full yet

    return check(result.response, {
      '429 carries Retry-After': (response) => Boolean(headerValue(response, 'Retry-After')),
      '429 carries RateLimit-Limit': (response) =>
        Boolean(headerValue(response, 'RateLimit-Limit')),
      '429 carries RateLimit-Remaining=0': (response) =>
        headerValue(response, 'RateLimit-Remaining') === '0',
      '429 body is RATE_LIMITED': () => Boolean(result.payload?.error?.code === 'RATE_LIMITED'),
    });
  });
}
