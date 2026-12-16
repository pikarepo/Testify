import { describe, expect, test } from 'bun:test';
import {
  hasAdminIdentity,
  hasFixtures,
  hasStudentIdentities,
  requireAdmin,
  requireFixtures,
  requireStudentA,
} from '../config/test-identities';
import type { ApiResponse } from '../helpers/api-client';
import { api } from '../helpers/api-client';
import {
  expectError,
  expectSuccess,
  extractDataArray,
  extractDataId,
  isRecord,
} from '../helpers/assertions';
import { CleanupRegistry } from '../helpers/cleanup';
import { createAssignment, deleteAssignment, uniqueSuffix } from '../helpers/test-data';

const OTHER_CLASS_PASSWORD = 'Security-Other-Class-Pass-123';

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
  'class and tenant isolation',
  () => {
    test('a student cannot access assignments belonging to another class', async () => {
      const admin = requireAdmin();
      const student = requireStudentA();
      const fixtures = requireFixtures();
      const cleanup = new CleanupRegistry();

      try {
        const classCode = `sec-${uniqueSuffix()
          .replace(/[^a-z0-9-]/gi, '')
          .toLowerCase()
          .slice(0, 18)}`;
        const classResponse = await api.post(
          '/catalog/classes',
          {
            code: classCode,
            name: `Security Isolation Class ${classCode}`,
            semesterId: fixtures.semesterId,
          },
          { identity: admin },
        );

        expect(classResponse.status).toBe(201);
        const classId = extractDataId(classResponse);
        expect(classId).not.toBeNull();

        if (!classId) {
          throw new Error('Class creation did not return an id.');
        }

        cleanup.add(async () => {
          await api.delete(`/catalog/classes/${encodeURIComponent(classId)}`, undefined, {
            identity: admin,
          });
        });

        const assignResponse = await api.post(
          `/catalog/subjects/${encodeURIComponent(fixtures.subjectId)}/assign`,
          { classId },
          { identity: admin },
        );
        expectSuccess(assignResponse);

        const created = await createAssignment(api, admin, fixtures, {
          title: `Other Class Assignment ${Date.now()}`,
          classId,
          targetAll: true,
          assignmentType: 'quiz',
          accessPassword: OTHER_CLASS_PASSWORD,
        });

        expect(created.response.status).toBe(201);

        if (!created.assignmentId) {
          throw new Error('Assignment creation did not return an id.');
        }

        const assignmentId = created.assignmentId;
        cleanup.add(() => deleteAssignment(api, admin, assignmentId));

        const mine = await api.get('/catalog/assignments/mine', { identity: student });
        expectSuccess(mine);
        expect(containsAssignment(mine, assignmentId)).toBe(false);

        const verify = await api.post(
          `/catalog/assignments/${encodeURIComponent(assignmentId)}/verify-password`,
          { password: OTHER_CLASS_PASSWORD },
          { identity: student },
        );
        expectError(verify, [403], 'FORBIDDEN');
      } finally {
        await cleanup.run();
      }
    });
  },
);
