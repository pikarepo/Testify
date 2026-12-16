import { describe, expect, test } from 'bun:test';
import { originUrl } from '../config/target';
import { api } from '../helpers/api-client';
import { expectNoInternalDisclosure, isRecord } from '../helpers/assertions';

describe('rate limiting and authentication abuse controls', () => {
  test('health reports rate limiting enabled', async () => {
    const response = await api.get(originUrl('/health'));
    expect(response.status).toBe(200);
    expect(isRecord(response.data)).toBe(true);

    if (!isRecord(response.data) || !isRecord(response.data.data)) {
      throw new Error('Unexpected health response shape.');
    }

    const healthData = response.data.data;
    expect(isRecord(healthData.rateLimit)).toBe(true);

    if (isRecord(healthData.rateLimit)) {
      // Finding F-002: the local test target reports rateLimit.enabled = false.
      expect(healthData.rateLimit.enabled).toBe(true);
    }
  });

  test('repeated invalid enrollment attempts trigger HTTP 429', async () => {
    const statuses: number[] = [];

    for (let attempt = 0; attempt < 35; attempt += 1) {
      const response = await api.post('/enrollment/verify', {
        code: `INVALID-RATE-LIMIT-${attempt}`,
      });
      statuses.push(response.status);
      expectNoInternalDisclosure(response.text);
    }

    // Finding F-002: all 35 requests returned 403 and none returned 429.
    expect(statuses).toContain(429);
  });

  test('health endpoint remains available after failed authentication attempts', async () => {
    const response = await api.get(originUrl('/health'));
    expect(response.status).toBe(200);
  });
});
