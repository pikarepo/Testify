import { describe, expect } from 'bun:test';
import {
  hasFixtures,
  hasStudentIdentities,
  requireFixtures,
  requireStudentA,
} from '../config/test-identities';
import { api } from '../helpers/api-client';
import { expectError, expectNoInternalDisclosure } from '../helpers/assertions';
import { securityTest as test } from '../helpers/security-test';

describe.skipIf(!process.env.TEST_BASE_URL || !process.env.TEST_BASE_URL)(
  'type confusion and parameter pollution',
  () => {
    test('null, array, and object bodies are rejected', async () => {
      const bodies: unknown[] = [null, [], ['GQ-5C27-8W43'], { code: { nested: true } }];

      for (const body of bodies) {
        const response = await api.post('/enrollment/verify', body);
        expectError(response, [400], 'VALIDATION_ERROR');
        expectNoInternalDisclosure(response.text);
      }
    });

    test('duplicate JSON keys do not cause server errors', async () => {
      const response = await api.request('POST', '/enrollment/verify', {
        rawBody: '{"code":"INVALID-ONE","code":"INVALID-TWO"}',
        contentType: 'application/json',
      });

      expect([400, 403]).toContain(response.status);
      expectNoInternalDisclosure(response.text);
    });

    test('duplicate query parameters do not cause server errors', async () => {
      if (!hasFixtures()) {
        return;
      }

      if (!hasStudentIdentities()) {
        return;
      }

      const fixtures = requireFixtures();
      const student = requireStudentA();
      const response = await api.get(
        `/catalog/classes?semesterId=${encodeURIComponent(fixtures.semesterId)}&semesterId=not-a-uuid`,
        { identity: student },
      );

      expect([200, 400, 401, 403]).toContain(response.status);
      expectNoInternalDisclosure(response.text);
    });

    test('array-style query parameters are rejected or ignored safely', async () => {
      const response = await api.get('/catalog/classes?semesterId[]=not-a-uuid');
      expect([200, 400, 401, 403]).toContain(response.status);
      expectNoInternalDisclosure(response.text);
    });

    test('unicode and control characters in codes are handled safely', async () => {
      const payloads = ['\u0000', 'GQ-5C27-8W43\u0000', '🔥🔥🔥', 'ＧＱ-５Ｃ２７-８Ｗ４３'];

      for (const code of payloads) {
        const response = await api.post('/enrollment/verify', { code });
        expect([200, 400, 403]).toContain(response.status);
        expect(response.status).not.toBe(500);
        expectNoInternalDisclosure(response.text);
      }
    });
  },
);
