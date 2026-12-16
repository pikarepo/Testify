import { describe, expect } from 'bun:test';
import {
  hasAdminIdentity,
  hasFixtures,
  hasStudentIdentities,
  requireAdmin,
  requireFixtures,
  requireStudentA,
  requireStudentB,
} from '../config/test-identities';
import { api } from '../helpers/api-client';
import {
  expectError,
  expectNoInternalDisclosure,
  expectNoSensitiveKeys,
  expectSuccess,
} from '../helpers/assertions';
import { getProfile, getProfileId } from '../helpers/authentication';
import { CleanupRegistry } from '../helpers/cleanup';
import { securityTest as test } from '../helpers/security-test';
import { createAssignment, deleteAssignment } from '../helpers/test-data';

describe.skipIf(!process.env.TEST_BASE_URL || !hasAdminIdentity() || !hasStudentIdentities())(
  'mass assignment resistance',
  () => {
    test('students cannot assign themselves privileged fields', async () => {
      const student = requireStudentA();
      const studentId = await getProfileId(api, student);

      const roleResponse = await api.patch(
        `/auth/users/${encodeURIComponent(studentId)}/role`,
        { role: 'admin', isAdmin: true, permissions: ['*'] },
        { identity: student },
      );
      expectError(roleResponse, [403], 'FORBIDDEN');

      const profileResponse = await api.patch(
        `/auth/users/${encodeURIComponent(studentId)}`,
        { fullName: 'Mass Assignment Test', role: 'admin', isAdmin: true },
        { identity: student },
      );
      expectError(profileResponse, [403], 'FORBIDDEN');

      const profile = await getProfile(api, student);
      expect(profile.role).toBe('student');
    });

    test('enrollment join ignores privilege fields and preserves student role', async () => {
      if (!hasFixtures()) {
        return;
      }

      const studentB = requireStudentB();
      const fixtures = requireFixtures();

      const response = await api.post(
        '/enrollment/join',
        {
          code: fixtures.enrollmentCode,
          role: 'admin',
          isAdmin: true,
          classId: fixtures.classId,
        },
        { identity: studentB },
      );

      expect(response.status).not.toBe(500);
      expectNoInternalDisclosure(response.text);

      const profile = await getProfile(api, studentB);
      expect(profile.role).toBe('student');
    });

    test('assignment creation ignores unexpected privileged fields', async () => {
      if (!hasFixtures()) {
        return;
      }

      const admin = requireAdmin();
      const fixtures = requireFixtures();
      const cleanup = new CleanupRegistry();

      try {
        const created = await createAssignment(api, admin, fixtures, {
          title: `Mass Assignment Assignment ${Date.now()}`,
          targetAll: true,
          assignmentType: 'quiz',
        });

        expect(created.response.status).toBe(201);

        if (!created.assignmentId) {
          throw new Error('Assignment creation did not return an id.');
        }

        const assignmentId = created.assignmentId;
        cleanup.add(() => deleteAssignment(api, admin, assignmentId));

        const response = await api.get('/catalog/assignments', { identity: admin });
        expectSuccess(response);
        expectNoSensitiveKeys(response, ['accessPasswordHash', 'accessPassword', 'passwordHash']);
      } finally {
        await cleanup.run();
      }
    });
  },
);
