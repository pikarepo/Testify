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
import { expectSuccess, extractDataArray, isRecord } from '../helpers/assertions';
import { getProfileId } from '../helpers/authentication';
import { CleanupRegistry } from '../helpers/cleanup';
import { createAssignment, deleteAssignment } from '../helpers/test-data';

function containsAssignment(response: ApiResponse, assignmentId: string): boolean {
  const items = extractDataArray(response);

  for (const item of items) {
    if (isRecord(item) && item.id === assignmentId) {
      return true;
    }
  }

  return false;
}

describe.skipIf(!hasAdminIdentity() || !hasStudentIdentities() || !hasFixtures())(
  'account isolation',
  () => {
    test('student identities remain isolated across session and assignment queries', async () => {
      const studentA = requireStudentA();
      const studentB = requireStudentB();

      const profileA = await api.get('/auth/me', { identity: studentA });
      const profileB = await api.get('/auth/me', { identity: studentB });
      const envelopeA = expectSuccess(profileA);
      const envelopeB = expectSuccess(profileB);

      expect(isRecord(envelopeA.data)).toBe(true);
      expect(isRecord(envelopeB.data)).toBe(true);

      if (isRecord(envelopeA.data) && isRecord(envelopeB.data)) {
        expect(envelopeA.data.id).not.toBe(envelopeB.data.id);
      }
    });

    test('student A cannot obtain student B assignments through query parameters', async () => {
      const admin = requireAdmin();
      const studentA = requireStudentA();
      const studentB = requireStudentB();
      const fixtures = requireFixtures();
      const studentBId = await getProfileId(api, studentB);
      const cleanup = new CleanupRegistry();

      try {
        const created = await createAssignment(api, admin, fixtures, {
          title: `Student B Targeted Test ${Date.now()}`,
          targetAll: false,
          studentId: studentBId,
          studentIds: [studentBId],
          assignmentType: 'quiz',
        });

        expect(created.response.status).toBe(201);

        if (!created.assignmentId) {
          throw new Error('Assignment creation did not return an id.');
        }

        const assignmentId = created.assignmentId;
        cleanup.add(() => deleteAssignment(api, admin, assignmentId));

        const spoofedQuery = await api.get(
          `/catalog/assignments/mine?studentId=${encodeURIComponent(studentBId)}`,
          { identity: studentA },
        );
        expectSuccess(spoofedQuery);
        expect(containsAssignment(spoofedQuery, assignmentId)).toBe(false);

        const realQuery = await api.get('/catalog/assignments/mine', { identity: studentB });
        expectSuccess(realQuery);
        expect(containsAssignment(realQuery, assignmentId)).toBe(true);
      } finally {
        await cleanup.run();
      }
    });
  },
);
