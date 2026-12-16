import { describe, expect } from 'bun:test';
import {
  hasAdminIdentity,
  hasFixtures,
  requireAdmin,
  requireFixtures,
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
import { securityTest as test } from '../helpers/security-test';
import { buildAssignmentPayload, deleteAssignment, uniqueSuffix } from '../helpers/test-data';

function listContainsAssignment(response: ApiResponse, assignmentId: string): boolean {
  const items = extractDataArray(response);

  for (const item of items) {
    if (isRecord(item) && item.id === assignmentId) {
      return true;
    }
  }

  return false;
}

function findAssignment(
  response: ApiResponse,
  assignmentId: string,
): Record<string, unknown> | null {
  const items = extractDataArray(response);

  for (const item of items) {
    if (isRecord(item) && item.id === assignmentId) {
      return item;
    }
  }

  return null;
}

describe.skipIf(!process.env.TEST_BASE_URL || !hasAdminIdentity() || !hasFixtures())(
  'data integrity',
  () => {
    test('assignment create, update, and delete keep list state consistent', async () => {
      const admin = requireAdmin();
      const fixtures = requireFixtures();
      const cleanup = new CleanupRegistry();
      let assignmentId: string | null = null;

      try {
        const createResponse = await api.post(
          '/catalog/assignments',
          buildAssignmentPayload(fixtures, {
            title: `Integrity Test ${uniqueSuffix()}`,
            targetAll: true,
            assignmentType: 'quiz',
          }),
          { identity: admin },
        );

        expect(createResponse.status).toBe(201);
        assignmentId = extractDataId(createResponse);
        expect(assignmentId).not.toBeNull();

        if (!assignmentId) {
          throw new Error('Assignment creation did not return an id.');
        }

        const createdId = assignmentId;
        cleanup.add(async () => {
          await deleteAssignment(api, admin, createdId);
        });

        const listAfterCreate = await api.get('/catalog/assignments', { identity: admin });
        expectSuccess(listAfterCreate);
        expect(listContainsAssignment(listAfterCreate, createdId)).toBe(true);

        const updatedTitle = `Updated Integrity Test ${uniqueSuffix()}`;
        const updateResponse = await api.patch(
          `/catalog/assignments/${encodeURIComponent(createdId)}`,
          { title: updatedTitle },
          { identity: admin },
        );
        expectSuccess(updateResponse);

        const listAfterUpdate = await api.get('/catalog/assignments', { identity: admin });
        expectSuccess(listAfterUpdate);
        const updatedAssignment = findAssignment(listAfterUpdate, createdId);
        expect(updatedAssignment).not.toBeNull();

        if (updatedAssignment) {
          expect(updatedAssignment.title).toBe(updatedTitle);
        }

        const deleteResponse = await api.delete(
          `/catalog/assignments/${encodeURIComponent(createdId)}`,
          undefined,
          { identity: admin },
        );
        expect([200, 204]).toContain(deleteResponse.status);

        const listAfterDelete = await api.get('/catalog/assignments', { identity: admin });
        expectSuccess(listAfterDelete);
        expect(listContainsAssignment(listAfterDelete, createdId)).toBe(false);
        assignmentId = null;
      } finally {
        if (assignmentId) {
          await cleanup.run();
        }
      }
    });

    test('failed assignment creation does not add a record', async () => {
      const admin = requireAdmin();
      const fixtures = requireFixtures();

      const before = await api.get('/catalog/assignments', { identity: admin });
      const beforeEnvelope = expectSuccess(before);
      const beforeCount = extractDataArray(before).length;

      const invalidPayload = {
        ...buildAssignmentPayload(fixtures),
        title: '',
        questionCount: 0,
      };
      const createResponse = await api.post('/catalog/assignments', invalidPayload, {
        identity: admin,
      });
      expectError(createResponse, [400], 'VALIDATION_ERROR');

      const after = await api.get('/catalog/assignments', { identity: admin });
      expectSuccess(after);
      const afterCount = extractDataArray(after).length;

      expect(beforeEnvelope.success).toBe(true);
      expect(afterCount).toBe(beforeCount);
    });
  },
);
