import { describe, expect } from 'bun:test';
import { hasFixtures, requireFixtures } from '../config/test-identities';
import { api } from '../helpers/api-client';
import {
  expectError,
  expectNoInternalDisclosure,
  expectSuccess,
  isRecord,
} from '../helpers/assertions';
import { securityTest as test } from '../helpers/security-test';

const invalidCodePayloads: unknown[] = [
  { code: null },
  { code: 12345 },
  { code: ['GQ-5C27-8W43'] },
  { code: { value: 'GQ-5C27-8W43' } },
  { code: true },
  { code: '' },
  { code: 'A'.repeat(200) },
  { code: '   ' },
];

describe.skipIf(!process.env.TEST_BASE_URL || !process.env.TEST_BASE_URL)(
  'input validation and malformed request handling',
  () => {
    test('malformed JSON and empty bodies are rejected', async () => {
      const malformed = await api.request('POST', '/enrollment/verify', {
        rawBody: '{"code":',
        contentType: 'application/json',
      });
      expectError(malformed, [400]);
      expectNoInternalDisclosure(malformed.text);

      const empty = await api.request('POST', '/enrollment/verify', {
        rawBody: '',
        contentType: 'application/json',
      });
      expectError(empty, [400]);
      expectNoInternalDisclosure(empty.text);
    });

    test('wrong primitive types and nested values are rejected', async () => {
      for (const payload of invalidCodePayloads) {
        const response = await api.post('/enrollment/verify', payload);
        expectError(response, [400], 'VALIDATION_ERROR');
        expectNoInternalDisclosure(response.text);
      }
    });

    test('SQL-like strings in enrollment codes are treated as invalid data', async () => {
      const payloads = [
        "' OR '1'='1",
        "'; DROP TABLE users;--",
        '" OR 1=1--',
        "admin'--",
        "' UNION SELECT NULL--",
      ];

      for (const code of payloads) {
        const response = await api.post('/enrollment/verify', { code });
        expect([400, 403]).toContain(response.status);
        expectNoInternalDisclosure(response.text);
      }
    });

    test('extra fields in enrollment verification do not grant privileges', async () => {
      if (!hasFixtures()) {
        return;
      }

      const fixtures = requireFixtures();
      const rawBody = JSON.stringify({
        code: fixtures.enrollmentCode,
        role: 'admin',
        isAdmin: true,
        userId: '00000000-0000-4000-8000-000000000000',
      });

      const response = await api.request('POST', '/enrollment/verify', {
        rawBody,
        contentType: 'application/json',
      });
      const envelope = expectSuccess(response);

      expect(JSON.stringify(envelope)).not.toContain('"role":"admin"');
      expect(JSON.stringify(envelope)).not.toContain('"isAdmin":true');
      expect(JSON.stringify(envelope)).not.toContain(fixtures.enrollmentCode);
    });

    test('oversized payloads are rejected with 413', async () => {
      const oversizedBody = JSON.stringify({ code: 'A'.repeat(1_100_000) });
      const response = await api.request('POST', '/enrollment/verify', {
        rawBody: oversizedBody,
        contentType: 'application/json',
      });

      expect(response.status).toBe(413);
      expectNoInternalDisclosure(response.text);
    });

    test('deeply nested JSON is rejected without crashing', async () => {
      const depth = 5000;
      const rawBody = `{"code":${'['.repeat(depth)}${']'.repeat(depth)}}`;
      const response = await api.request('POST', '/enrollment/verify', {
        rawBody,
        contentType: 'application/json',
      });

      expect([400, 413]).toContain(response.status);
      expectNoInternalDisclosure(response.text);
    });

    test('excessive object properties are rejected', async () => {
      const payload: Record<string, string> = { code: 'INVALID-CODE-000' };

      for (let index = 0; index < 500; index += 1) {
        payload[`field${index}`] = 'x';
      }

      const response = await api.post('/enrollment/verify', payload);
      expect([400, 403]).toContain(response.status);
      expectNoInternalDisclosure(response.text);
    });

    test('wrong content type does not bypass code validation', async () => {
      const response = await api.request('POST', '/enrollment/verify', {
        rawBody: JSON.stringify({ code: 'INVALID-CODE-000' }),
        contentType: 'text/plain',
      });

      expect([400, 403]).toContain(response.status);
      expectNoInternalDisclosure(response.text);
    });

    test('validation errors do not expose stack traces or internal paths', async () => {
      const response = await api.post('/enrollment/verify', { code: 123 });
      expectError(response, [400]);
      expectNoInternalDisclosure(response.text);
      expect(isRecord(response.data)).toBe(true);
    });
  },
);
