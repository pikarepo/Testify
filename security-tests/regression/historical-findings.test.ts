import { describe, expect } from 'bun:test';
import { originUrl } from '../config/target';
import { identities } from '../config/test-identities';
import { api } from '../helpers/api-client';
import { securityTest as test } from '../helpers/security-test';
import { markExpectsThrottle } from '../helpers/test-context';

describe.skipIf(!process.env.TEST_BASE_URL || !process.env.TEST_BASE_URL)(
  'historical finding regression tests',
  () => {
    test('F-001 logout invalidates the previous server-side session', async () => {
      const candidates = (identities.studentSessions ?? []).slice().reverse();
      let identity = candidates[0];

      for (const candidate of candidates) {
        const probe = await api.get('/auth/me', { identity: candidate });
        if (probe.status === 200) {
          identity = candidate;
          break;
        }
      }

      if (!identity) {
        throw new Error('No disposable student session available for F-001.');
      }

      const before = await api.get('/auth/me', { identity });
      expect(before.status).toBe(200);

      const logout = await api.post('/auth/logout', undefined, { identity });
      expect([200, 204]).toContain(logout.status);

      const after = await api.get('/auth/me', { identity });
      expect([401, 403]).toContain(after.status);
    }, 30000);

    test('F-002 rate limiting enforces the configured threshold', async () => {
      markExpectsThrottle();
      const statuses: number[] = [];

      for (let attempt = 0; attempt < 35; attempt += 1) {
        const response = await api.post('/enrollment/verify', {
          code: `HISTORICAL-RATE-LIMIT-${attempt}`,
        });
        statuses.push(response.status);
        if (response.status === 429) {
          break;
        }
      }

      expect(statuses).toContain(429);
    });

    test('F-003 anonymous catalog reads are rejected', async () => {
      const semesters = await api.get('/catalog/semesters');
      const classes = await api.get('/catalog/classes');

      expect([401, 403]).toContain(semesters.status);
      expect([401, 403]).toContain(classes.status);
    });

    test('F-004 anonymous publishing does not disclose deployment secrets', async () => {
      const response = await api.post('/app/version/publish', {});

      expect([401, 403, 404, 405, 503]).toContain(response.status);
      expect(response.text).not.toContain('ANDROID_RELEASE_TOKEN');
      expect(response.text).not.toContain('process.env');
    });

    test('F-005 public health response is minimal', async () => {
      const response = await api.get(originUrl('/health'));

      expect(response.status).toBe(200);

      if (
        typeof response.data !== 'object' ||
        response.data === null ||
        !('data' in response.data) ||
        typeof response.data.data !== 'object' ||
        response.data.data === null
      ) {
        throw new Error('Unexpected health response shape.');
      }

      const healthData = response.data.data as Record<string, unknown>;
      expect(Object.keys(healthData).sort()).toEqual(['rateLimit', 'status']);
      expect(typeof healthData.status).toBe('string');

      if (typeof healthData.rateLimit !== 'object' || healthData.rateLimit === null) {
        throw new Error('Missing rate limit status.');
      }

      expect((healthData.rateLimit as Record<string, unknown>).enabled).toBe(true);
    });
  },
);
