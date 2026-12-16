import { describe, expect } from 'bun:test';
import { originUrl } from '../config/target';
import { api } from '../helpers/api-client';
import { expectNoInternalDisclosure, expectSuccess } from '../helpers/assertions';
import { runWithConcurrency } from '../helpers/concurrency';
import { securityTest as test } from '../helpers/security-test';

describe.skipIf(!process.env.TEST_BASE_URL || !process.env.TEST_BASE_URL)(
  'resource exhaustion and recovery',
  () => {
    test('bounded concurrent invalid requests do not destabilize the API', async () => {
      const tasks = Array.from(
        { length: 20 },
        (_, index) => () => api.post('/enrollment/verify', { code: `INVALID-BURST-${index}` }),
      );

      const responses = await runWithConcurrency(tasks, 5);
      const statuses = responses.map((response) => response.status);

      for (const response of responses) {
        expect([403, 429]).toContain(response.status);
        expectNoInternalDisclosure(response.text);
        expect(response.durationMs).toBeLessThan(5000);
      }

      expect(statuses.length).toBe(20);

      const health = await api.get(originUrl('/health'));
      expect(health.status).toBe(200);
      expectSuccess(health);
    });

    test('large query limits are rejected before expensive work', async () => {
      const response = await api.get('/catalog/questions?limit=1000000&offset=0');
      expect([400, 401, 403]).toContain(response.status);
      expectNoInternalDisclosure(response.text);
    });

    test('oversized request bodies are rejected without crashing', async () => {
      const response = await api.request('POST', '/enrollment/verify', {
        rawBody: JSON.stringify({ code: 'A'.repeat(1_100_000) }),
        contentType: 'application/json',
      });

      expect(response.status).toBe(413);
      expectNoInternalDisclosure(response.text);

      const health = await api.get(originUrl('/health'));
      expect(health.status).toBe(200);
    });
  },
);
