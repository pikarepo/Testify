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
import {
  expectError,
  expectNoInternalDisclosure,
  expectNoSensitiveKeys,
  expectSuccess,
  isRecord,
} from '../helpers/assertions';
import { getProfileId } from '../helpers/authentication';
import { securityTest as test } from '../helpers/security-test';
import { uniqueEnrollmentCode } from '../helpers/test-data';

const adminOnlyGetPaths = [
  '/auth/users',
  '/auth/users/blocked',
  '/admin/settings',
  '/admin/enrollment-codes',
  '/analytics/overview',
  '/analytics/students',
  '/analytics/attempts',
  '/analytics/export.csv',
  '/catalog/chapters/all',
  '/quiz/admin/stats',
  '/submissions/assignments/00000000-0000-4000-8000-000000000000',
];

describe.skipIf(!process.env.TEST_BASE_URL || !hasAdminIdentity() || !hasStudentIdentities())(
  'function-level authorization',
  () => {
    test('students are denied admin-only GET endpoints', async () => {
      const student = requireStudentA();

      for (const path of adminOnlyGetPaths) {
        const response = await api.get(path, { identity: student });
        expectError(response, [403], 'FORBIDDEN');
        expectNoInternalDisclosure(response.text);
      }
    });

    test('students are denied admin-only mutations and role changes', async () => {
      const admin = requireAdmin();
      const student = requireStudentA();
      const adminId = await getProfileId(api, admin);
      const studentId = await getProfileId(api, student);
      const fixtures = hasFixtures() ? requireFixtures() : null;
      const classId = fixtures?.classId ?? '00000000-0000-4000-8000-000000000000';
      const semesterId = fixtures?.semesterId ?? '00000000-0000-4000-8000-000000000000';

      const attempts: Array<{ method: 'POST' | 'PATCH' | 'DELETE'; path: string; body: unknown }> =
        [
          {
            method: 'PATCH',
            path: `/auth/users/${encodeURIComponent(studentId)}/role`,
            body: { role: 'admin' },
          },
          {
            method: 'PATCH',
            path: `/auth/users/${encodeURIComponent(studentId)}`,
            body: { fullName: 'Hacked Student' },
          },
          {
            method: 'PATCH',
            path: `/auth/users/${encodeURIComponent(adminId)}/block`,
            body: { blocked: true },
          },
          {
            method: 'POST',
            path: '/admin/enrollment-codes',
            body: { classId, code: uniqueEnrollmentCode('SEC-STU'), label: 'security test' },
          },
          { method: 'PATCH', path: '/admin/settings', body: { examPassPercentage: 50 } },
          {
            method: 'POST',
            path: '/catalog/classes',
            body: { code: 'sec-class', name: 'Security Class', semesterId },
          },
          { method: 'POST', path: '/catalog/subjects', body: {} },
          { method: 'POST', path: '/catalog/questions', body: {} },
          { method: 'POST', path: '/catalog/assignments', body: {} },
          { method: 'POST', path: '/catalog/import', body: {} },
          {
            method: 'POST',
            path: '/analytics/attempts/00000000-0000-4000-8000-000000000000/extend',
            body: { minutes: 30 },
          },
          {
            method: 'POST',
            path: '/analytics/attempts/00000000-0000-4000-8000-000000000000/void',
            body: {},
          },
          {
            method: 'POST',
            path: '/analytics/attempts/00000000-0000-4000-8000-000000000000/review',
            body: { awardedMarks: 100 },
          },
          {
            method: 'PATCH',
            path: '/submissions/pages/00000000-0000-4000-8000-000000000000/annotations',
            body: {},
          },
          {
            method: 'DELETE',
            path: '/catalog/assignments/00000000-0000-4000-8000-000000000000',
            body: undefined,
          },
        ];

      for (const attempt of attempts) {
        const response = await api.request(attempt.method, attempt.path, {
          identity: student,
          body: attempt.body,
        });

        expectError(response, [403], 'FORBIDDEN');
        expectNoInternalDisclosure(response.text);
      }
    });

    test('admins can access admin endpoints without exposing sensitive fields', async () => {
      const admin = requireAdmin();

      const users = await api.get('/auth/users', { identity: admin });
      const usersEnvelope = expectSuccess(users);
      expect(Array.isArray(usersEnvelope.data)).toBe(true);
      expectNoSensitiveKeys(usersEnvelope, [
        'password',
        'passwordHash',
        'accessPasswordHash',
        'token',
        'sessionToken',
        'secret',
      ]);

      const settings = await api.get('/admin/settings', { identity: admin });
      const settingsEnvelope = expectSuccess(settings);
      expect(isRecord(settingsEnvelope.data)).toBe(true);
      expectNoSensitiveKeys(settingsEnvelope, ['password', 'passwordHash', 'token', 'secret']);

      const enrollmentCodes = await api.get('/admin/enrollment-codes', { identity: admin });
      expectSuccess(enrollmentCodes);
    });
  },
);

describe.skipIf(!process.env.TEST_BASE_URL)('unauthenticated catalog disclosure checks', () => {
  test('unauthenticated callers cannot list semesters', async () => {
    const response = await api.get('/catalog/semesters');
    // Finding F-003: the API currently returns 200 with semester data without authentication.
    expect([401, 403]).toContain(response.status);
  });

  test('unauthenticated callers cannot list classes', async () => {
    const response = await api.get('/catalog/classes');
    // Finding F-003: the API currently returns 200 with class data without authentication.
    expect([401, 403]).toContain(response.status);
  });
});
