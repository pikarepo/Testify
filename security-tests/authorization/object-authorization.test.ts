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
import type { ApiResponse } from '../helpers/api-client';
import { api } from '../helpers/api-client';
import {
  expectError,
  expectNoInternalDisclosure,
  expectNoSensitiveKeys,
  expectSuccess,
  extractDataArray,
  isRecord,
} from '../helpers/assertions';
import { getProfileId } from '../helpers/authentication';
import { CleanupRegistry } from '../helpers/cleanup';
import { createAssignment, deleteAssignment } from '../helpers/test-data';

const TARGETED_PASSWORD = 'Security-Targeted-Pass-123';

function assignmentListContains(response: ApiResponse, assignmentId: string): boolean {
  const items = extractDataArray(response);

  for (const item of items) {
    if (isRecord(item) && item.id === assignmentId) {
      return true;
    }
  }

  return false;
}

describe.skipIf(!hasAdminIdentity() || !hasStudentIdentities() || !hasFixtures())(
  'object-level authorization',
  () => {
    test('a student cannot access an assignment targeted to another student', async () => {
      const admin = requireAdmin();
      const studentA = requireStudentA();
      const studentB = requireStudentB();
      const fixtures = requireFixtures();
      const cleanup = new CleanupRegistry();
      const studentAId = await getProfileId(api, studentA);

      try {
        const created = await createAssignment(api, admin, fixtures, {
          title: `Targeted Security Test ${Date.now()}`,
          targetAll: false,
          studentId: studentAId,
          studentIds: [studentAId],
          paperUploadEnabled: true,
          assignmentType: 'file_assignment',
          accessPassword: TARGETED_PASSWORD,
        });

        expect(created.response.status).toBe(201);
        expect(created.assignmentId).not.toBeNull();

        if (!created.assignmentId) {
          throw new Error('Assignment creation did not return an id.');
        }

        const assignmentId = created.assignmentId;
        cleanup.add(() => deleteAssignment(api, admin, assignmentId));

        const mineForA = await api.get('/catalog/assignments/mine', { identity: studentA });
        expectSuccess(mineForA);
        expect(assignmentListContains(mineForA, assignmentId)).toBe(true);

        const mineForB = await api.get('/catalog/assignments/mine', { identity: studentB });
        expectSuccess(mineForB);
        expect(assignmentListContains(mineForB, assignmentId)).toBe(false);

        const verifyForB = await api.post(
          `/catalog/assignments/${encodeURIComponent(assignmentId)}/verify-password`,
          { password: TARGETED_PASSWORD },
          { identity: studentB },
        );
        expectError(verifyForB, [403], 'FORBIDDEN');

        const submissionForB = await api.get(
          `/submissions/assignments/${encodeURIComponent(assignmentId)}/mine`,
          { identity: studentB },
        );
        expectError(submissionForB, [403], 'FORBIDDEN');

        const submissionForA = await api.get(
          `/submissions/assignments/${encodeURIComponent(assignmentId)}/mine`,
          { identity: studentA },
        );
        expectSuccess(submissionForA);
      } finally {
        await cleanup.run();
      }
    });

    test('students cannot access admin-only submission collections by identifier', async () => {
      const studentA = requireStudentA();
      const fixtures = requireFixtures();
      const fakeAssignmentId = '00000000-0000-4000-8000-000000000000';
      const fakeSubmissionId = '11111111-1111-4111-8111-111111111111';

      const listResponse = await api.get(
        `/submissions/assignments/${encodeURIComponent(fakeAssignmentId)}`,
        { identity: studentA },
      );
      expectError(listResponse, [403], 'FORBIDDEN');

      const getResponse = await api.get(`/submissions/${encodeURIComponent(fakeSubmissionId)}`, {
        identity: studentA,
      });
      expectError(getResponse, [403], 'FORBIDDEN');

      const adminList = await api.get(
        `/submissions/assignments/${encodeURIComponent(fixtures.classId ? fakeAssignmentId : fakeAssignmentId)}`,
        { identity: requireAdmin() },
      );
      expect([200, 404]).toContain(adminList.status);
      expectNoInternalDisclosure(adminList.text);
    });

    test('assignment metadata does not expose password hashes to students', async () => {
      const admin = requireAdmin();
      const studentA = requireStudentA();
      const fixtures = requireFixtures();
      const cleanup = new CleanupRegistry();

      try {
        const created = await createAssignment(api, admin, fixtures, {
          title: `Password Metadata Test ${Date.now()}`,
          targetAll: true,
          assignmentType: 'file_assignment',
          paperUploadEnabled: true,
          accessPassword: TARGETED_PASSWORD,
        });

        expect(created.response.status).toBe(201);

        if (!created.assignmentId) {
          throw new Error('Assignment creation did not return an id.');
        }

        const assignmentId = created.assignmentId;
        cleanup.add(() => deleteAssignment(api, admin, assignmentId));

        const mine = await api.get('/catalog/assignments/mine', { identity: studentA });
        expectSuccess(mine);
        expectNoSensitiveKeys(mine, ['accessPasswordHash', 'accessPassword', 'passwordHash']);

        const adminView = await api.get('/catalog/assignments', { identity: admin });
        expectSuccess(adminView);
        expectNoSensitiveKeys(adminView, ['accessPasswordHash', 'accessPassword', 'passwordHash']);
      } finally {
        await cleanup.run();
      }
    });

    test('students cannot read other students analytics reports', async () => {
      const studentA = requireStudentA();
      const studentB = requireStudentB();
      const studentAId = await getProfileId(api, studentA);
      const studentBId = await getProfileId(api, studentB);

      const reportResponse = await api.get(
        `/analytics/students/${encodeURIComponent(studentAId)}/report`,
        { identity: studentB },
      );
      expectError(reportResponse, [403], 'FORBIDDEN');

      const progressResponse = await api.get(
        `/analytics/students/${encodeURIComponent(studentBId)}/progress`,
        { identity: studentA },
      );
      expectError(progressResponse, [403], 'FORBIDDEN');

      const attemptsResponse = await api.get(
        `/analytics/students/${encodeURIComponent(studentBId)}/attempts`,
        { identity: studentA },
      );
      expectError(attemptsResponse, [403], 'FORBIDDEN');
    });
  },
);
