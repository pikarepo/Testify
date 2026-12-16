import { describe, expect } from 'bun:test';
import {
  hasAdminIdentity,
  hasFixtures,
  hasStudentIdentities,
  requireAdmin,
  requireFixtures,
  requireStudentA,
} from '../config/test-identities';
import { api } from '../helpers/api-client';
import { expectNoInternalDisclosure } from '../helpers/assertions';
import { securityTest as test } from '../helpers/security-test';

const injectionPayloads = [
  "' OR '1'='1",
  "'; DROP TABLE users;--",
  '" OR 1=1--',
  "admin'--",
  "' UNION SELECT NULL--",
  "1' AND pg_sleep(2)--",
  "'; SELECT pg_sleep(2);--",
];

function expectNoSqlErrors(text: string): void {
  expectNoInternalDisclosure(text);
  expect(text.toLowerCase()).not.toContain('syntax error');
  expect(text.toLowerCase()).not.toContain('pg_');
  expect(text.toLowerCase()).not.toContain('relation "');
  expect(text.toLowerCase()).not.toContain('column "');
}

describe.skipIf(!process.env.TEST_BASE_URL || !process.env.TEST_BASE_URL)(
  'SQL injection and query manipulation resistance',
  () => {
    test('enrollment verification treats injection strings as invalid codes', async () => {
      for (const code of injectionPayloads) {
        const response = await api.post('/enrollment/verify', { code });
        expect([400, 401, 403]).toContain(response.status);
        expect(response.status).not.toBe(500);
        expect(response.durationMs).toBeLessThan(3000);
        expectNoSqlErrors(response.text);
      }
    });

    test('catalog class filtering rejects SQL injection in semesterId', async () => {
      for (const payload of injectionPayloads) {
        const response = await api.get(
          `/catalog/classes?semesterId=${encodeURIComponent(payload)}`,
        );
        expect([400, 401, 403]).toContain(response.status);
        expect(response.status).not.toBe(500);
        expectNoSqlErrors(response.text);
      }
    });

    test('valid catalog class filtering still works', async () => {
      if (!hasFixtures()) {
        return;
      }

      if (!hasStudentIdentities()) {
        return;
      }

      const fixtures = requireFixtures();
      const student = requireStudentA();
      const response = await api.get(
        `/catalog/classes?semesterId=${encodeURIComponent(fixtures.semesterId)}`,
        { identity: student },
      );
      expect(response.status).toBe(200);
      expectNoSqlErrors(response.text);
    });

    test('admin user search injection strings do not cause SQL errors', async () => {
      if (!hasAdminIdentity()) {
        return;
      }

      const admin = requireAdmin();

      for (const payload of injectionPayloads) {
        const response = await api.get(`/auth/users?search=${encodeURIComponent(payload)}`, {
          identity: admin,
        });
        expect([200, 400]).toContain(response.status);
        expect(response.status).not.toBe(500);
        expect(response.durationMs).toBeLessThan(3000);
        expectNoSqlErrors(response.text);
      }
    });

    test('question sorting and filtering injection strings do not cause SQL errors', async () => {
      if (!hasAdminIdentity()) {
        return;
      }

      const admin = requireAdmin();

      for (const payload of injectionPayloads) {
        const response = await api.get(
          `/catalog/questions?limit=1&sortBy=${encodeURIComponent(payload)}&types=${encodeURIComponent(payload)}`,
          { identity: admin },
        );
        expect([200, 400]).toContain(response.status);
        expect(response.status).not.toBe(500);
        expectNoSqlErrors(response.text);
      }
    });

    test('invalid UUID path parameters fail validation without SQL errors', async () => {
      if (!hasAdminIdentity()) {
        return;
      }

      const admin = requireAdmin();
      const report = await api.get('/analytics/students/not-a-uuid/report', { identity: admin });
      expect([400, 404]).toContain(report.status);
      expectNoSqlErrors(report.text);

      const role = await api.patch(
        '/auth/users/not-a-uuid/role',
        { role: 'student' },
        { identity: admin },
      );
      expect([400, 404]).toContain(role.status);
      expectNoSqlErrors(role.text);
    });
  },
);
