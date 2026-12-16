import { describe, expect } from 'bun:test';
import { originUrl } from '../config/target';
import {
  hasAdminIdentity,
  hasFixtures,
  requireAdmin,
  requireFixtures,
} from '../config/test-identities';
import { api } from '../helpers/api-client';
import { expectNoInternalDisclosure, expectSuccess, extractDataId } from '../helpers/assertions';
import { CleanupRegistry } from '../helpers/cleanup';
import { runWithConcurrency } from '../helpers/concurrency';
import { securityTest as test } from '../helpers/security-test';
import { createAssignment, deleteAssignment, uniqueEnrollmentCode } from '../helpers/test-data';

describe.skipIf(!process.env.TEST_BASE_URL || !hasAdminIdentity() || !hasFixtures())(
  'race conditions and concurrency',
  () => {
    test('concurrent enrollment code creation enforces uniqueness', async () => {
      const admin = requireAdmin();
      const fixtures = requireFixtures();
      const cleanup = new CleanupRegistry();
      const code = uniqueEnrollmentCode('SEC-RACE');

      try {
        const tasks = [1, 2, 3].map(
          () => () =>
            api.post(
              '/admin/enrollment-codes',
              { classId: fixtures.classId, code, label: 'security race test', maxUses: 1 },
              { identity: admin },
            ),
        );

        const responses = await runWithConcurrency(tasks, 3);
        const statuses = responses.map((response) => response.status).sort((a, b) => a - b);

        expect(statuses).toEqual([201, 409, 409]);

        for (const response of responses) {
          expectNoInternalDisclosure(response.text);

          if (response.status === 201) {
            const id = extractDataId(response);

            if (id) {
              cleanup.add(async () => {
                await api.delete(`/admin/enrollment-codes/${encodeURIComponent(id)}`, undefined, {
                  identity: admin,
                });
              });
            }
          }
        }
      } finally {
        await cleanup.run();
      }
    });

    test('concurrent assignment deletion does not produce server errors', async () => {
      const admin = requireAdmin();
      const fixtures = requireFixtures();
      const cleanup = new CleanupRegistry();

      try {
        const created = await createAssignment(api, admin, fixtures, {
          title: `Concurrent Delete Test ${Date.now()}`,
          targetAll: true,
          assignmentType: 'quiz',
        });

        expect(created.response.status).toBe(201);

        if (!created.assignmentId) {
          throw new Error('Assignment creation did not return an id.');
        }

        const assignmentId = created.assignmentId;
        cleanup.add(() => deleteAssignment(api, admin, assignmentId));

        const tasks = [1, 2, 3, 4, 5].map(
          () => () =>
            api.delete(`/catalog/assignments/${encodeURIComponent(assignmentId)}`, undefined, {
              identity: admin,
            }),
        );

        const responses = await runWithConcurrency(tasks, 5);
        const statuses = responses.map((response) => response.status);

        expect(statuses).toContain(204);

        for (const response of responses) {
          expect([204, 404]).toContain(response.status);
          expectNoInternalDisclosure(response.text);
        }
      } finally {
        await cleanup.run();
      }
    });

    test('concurrent invalid enrollment attempts do not cause server errors', async () => {
      const tasks = [1, 2, 3, 4, 5, 6, 7, 8].map(
        () => () => api.post('/enrollment/verify', { code: 'INVALID-CONCURRENT-CODE' }),
      );

      const responses = await runWithConcurrency(tasks, 4);

      for (const response of responses) {
        expect([403, 429]).toContain(response.status);
        expectNoInternalDisclosure(response.text);
      }

      const health = await api.get(originUrl('/health'));
      expect(health.status).toBe(200);
      expectSuccess(health);
    });
  },
);
