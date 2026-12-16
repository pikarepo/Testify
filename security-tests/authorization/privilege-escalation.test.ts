import { describe, expect } from 'bun:test';
import {
  hasAdminIdentity,
  hasStudentIdentities,
  requireAdmin,
  requireStudentA,
} from '../config/test-identities';
import { api } from '../helpers/api-client';
import { expectError, expectNoInternalDisclosure, expectSuccess } from '../helpers/assertions';
import { getProfile, getProfileId } from '../helpers/authentication';
import { securityTest as test } from '../helpers/security-test';

describe.skipIf(!process.env.TEST_BASE_URL || !hasAdminIdentity() || !hasStudentIdentities())(
  'privilege escalation resistance',
  () => {
    test('students cannot promote themselves or modify their profile role', async () => {
      const student = requireStudentA();
      const studentId = await getProfileId(api, student);

      const promote = await api.patch(
        `/auth/users/${encodeURIComponent(studentId)}/role`,
        { role: 'admin', isAdmin: true },
        { identity: student },
      );
      expectError(promote, [403], 'FORBIDDEN');

      const update = await api.patch(
        `/auth/users/${encodeURIComponent(studentId)}`,
        { fullName: 'Escalated', role: 'admin' },
        { identity: student },
      );
      expectError(update, [403], 'FORBIDDEN');

      const profile = await getProfile(api, student);
      expect(profile.role).toBe('student');
    });

    test('students cannot block administrators or other users', async () => {
      const admin = requireAdmin();
      const student = requireStudentA();
      const adminId = await getProfileId(api, admin);

      const block = await api.patch(
        `/auth/users/${encodeURIComponent(adminId)}/block`,
        { blocked: true, reason: 'security test' },
        { identity: student },
      );
      expectError(block, [403], 'FORBIDDEN');

      const adminCheck = await api.get('/auth/me', { identity: admin });
      expect(adminCheck.status).toBe(200);
    });

    test('email/password sign-up and sign-in are disabled', async () => {
      const signUp = await api.post('/auth/sign-up/email', {
        email: 'security-test-signup@example.local',
        password: 'SecurityTest123!',
        name: 'Security Test',
      });
      expect([400, 403, 404]).toContain(signUp.status);
      expectNoInternalDisclosure(signUp.text);

      const signIn = await api.post('/auth/sign-in/email', {
        email: 'security-test-signup@example.local',
        password: 'SecurityTest123!',
      });
      expect([400, 403, 404]).toContain(signIn.status);
      expectNoInternalDisclosure(signIn.text);
    });

    test('admin role changes require explicit admin authorization', async () => {
      const admin = requireAdmin();
      const student = requireStudentA();
      const studentId = await getProfileId(api, student);

      const response = await api.patch(
        `/auth/users/${encodeURIComponent(studentId)}/role`,
        { role: 'student' },
        { identity: admin },
      );

      expectSuccess(response);
      const profile = await getProfile(api, student);
      expect(profile.role).toBe('student');
    });
  },
);
