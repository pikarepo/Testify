import { describe, expect, test } from 'bun:test';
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
import { getProfileId } from '../helpers/authentication';
import { CleanupRegistry } from '../helpers/cleanup';
import { createAssignment, deleteAssignment } from '../helpers/test-data';

const ASSIGNMENT_PASSWORD = 'Security-Workflow-Pass-123';

describe.skipIf(!hasAdminIdentity() || !hasStudentIdentities() || !hasFixtures())(
  'business logic and workflow abuse',
  () => {
    test('assignment password verification rejects wrong passwords and accepts the correct password', async () => {
      const admin = requireAdmin();
      const studentA = requireStudentA();
      const studentB = requireStudentB();
      const fixtures = requireFixtures();
      const cleanup = new CleanupRegistry();

      try {
        const created = await createAssignment(api, admin, fixtures, {
          title: `Password Workflow Test ${Date.now()}`,
          targetAll: true,
          assignmentType: 'file_assignment',
          paperUploadEnabled: true,
          accessPassword: ASSIGNMENT_PASSWORD,
        });

        expect(created.response.status).toBe(201);

        if (!created.assignmentId) {
          throw new Error('Assignment creation did not return an id.');
        }

        const assignmentId = created.assignmentId;
        cleanup.add(() => deleteAssignment(api, admin, assignmentId));

        const wrongPassword = await api.post(
          `/catalog/assignments/${encodeURIComponent(assignmentId)}/verify-password`,
          { password: 'Wrong-Password-123' },
          { identity: studentA },
        );
        expectError(wrongPassword, [403]);

        const correctPassword = await api.post(
          `/catalog/assignments/${encodeURIComponent(assignmentId)}/verify-password`,
          { password: ASSIGNMENT_PASSWORD },
          { identity: studentA },
        );
        const correctEnvelope = expectSuccess(correctPassword);
        expect(correctEnvelope.data).toEqual({ valid: true });

        const classmatePassword = await api.post(
          `/catalog/assignments/${encodeURIComponent(assignmentId)}/verify-password`,
          { password: ASSIGNMENT_PASSWORD },
          { identity: studentB },
        );
        expectSuccess(classmatePassword);

        const mine = await api.get('/catalog/assignments/mine', { identity: studentA });
        expectSuccess(mine);
        expectNoSensitiveKeys(mine, ['accessPasswordHash', 'accessPassword', 'passwordHash']);
      } finally {
        await cleanup.run();
      }
    });

    test('targeted assignment password verification does not reveal assignment existence to other students', async () => {
      const admin = requireAdmin();
      const studentA = requireStudentA();
      const studentB = requireStudentB();
      const fixtures = requireFixtures();
      const cleanup = new CleanupRegistry();
      const studentAId = await getProfileId(api, studentA);

      try {
        const created = await createAssignment(api, admin, fixtures, {
          title: `Targeted Password Workflow ${Date.now()}`,
          targetAll: false,
          studentId: studentAId,
          studentIds: [studentAId],
          assignmentType: 'file_assignment',
          paperUploadEnabled: true,
          accessPassword: ASSIGNMENT_PASSWORD,
        });

        expect(created.response.status).toBe(201);

        if (!created.assignmentId) {
          throw new Error('Assignment creation did not return an id.');
        }

        const assignmentId = created.assignmentId;
        cleanup.add(() => deleteAssignment(api, admin, assignmentId));

        const responseForB = await api.post(
          `/catalog/assignments/${encodeURIComponent(assignmentId)}/verify-password`,
          { password: ASSIGNMENT_PASSWORD },
          { identity: studentB },
        );
        expectError(responseForB, [403], 'FORBIDDEN');

        const responseForA = await api.post(
          `/catalog/assignments/${encodeURIComponent(assignmentId)}/verify-password`,
          { password: ASSIGNMENT_PASSWORD },
          { identity: studentA },
        );
        expectSuccess(responseForA);
      } finally {
        await cleanup.run();
      }
    });

    test('assignment password verification requires a non-empty password', async () => {
      const admin = requireAdmin();
      const studentA = requireStudentA();
      const fixtures = requireFixtures();
      const cleanup = new CleanupRegistry();

      try {
        const created = await createAssignment(api, admin, fixtures, {
          title: `Empty Password Test ${Date.now()}`,
          targetAll: true,
          assignmentType: 'file_assignment',
          paperUploadEnabled: true,
          accessPassword: ASSIGNMENT_PASSWORD,
        });

        expect(created.response.status).toBe(201);

        if (!created.assignmentId) {
          throw new Error('Assignment creation did not return an id.');
        }

        const assignmentId = created.assignmentId;
        cleanup.add(() => deleteAssignment(api, admin, assignmentId));

        const response = await api.post(
          `/catalog/assignments/${encodeURIComponent(assignmentId)}/verify-password`,
          { password: '' },
          { identity: studentA },
        );
        expectError(response, [400], 'VALIDATION_ERROR');
        expectNoInternalDisclosure(response.text);
      } finally {
        await cleanup.run();
      }
    });
  },
);
