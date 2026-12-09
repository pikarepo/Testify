import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import {
  apiCall,
  apiHealthy,
  createUser,
  dbExec,
  deleteUser,
  integrationConfigured,
  unwrap,
} from './helpers/integration';
import { ensureAdminSession, seedCatalog } from './helpers/seed';

/**
 * Regression tests for API security bugs found in the live app:
 * - missing/weak authentication and admin guards
 * - blocklist enforcement being overwritten by a second composition root
 * - assignments and attempts leaking across students/classes
 * - partial DTO updates silently resetting assignment scope
 */

interface User {
  id: string;
  token: string;
}

let ready = false;
let adminToken = '';
let studentA: User;
let studentB: User;
let noClassStudent: User;
let classChanger: User;
let foreignDomainUser: User;
let classId = '';
let otherClassId = '';
let semesterId = '';
let subjectId = '';
let assignmentId = '';
let attemptId = '';
let allowedDomains: string[] = [];

beforeAll(async () => {
  if (!integrationConfigured || !(await apiHealthy())) return;

  await seedCatalog();
  adminToken = await ensureAdminSession();
  const me = await apiCall('/api/auth/me', { token: adminToken });
  expect(me.status).toBe(200);

  const classes = unwrap<any[]>(await apiCall('/api/catalog/classes', { token: adminToken }));
  const classroom =
    classes.find((item) => item.code === 'bscs-1a') ?? classes.find((item) => item.isActive);
  if (!classroom) return;
  classId = classroom.id;
  semesterId = classroom.semesterId;
  const otherClass = classes.find((item) => item.id !== classId && item.isActive);
  otherClassId = otherClass?.id ?? '';

  const subjects = unwrap<any[]>(
    await apiCall(`/api/catalog/subjects?classId=${classId}`, { token: adminToken }),
  );
  subjectId = subjects[0]?.id ?? '';

  const stamp = crypto.randomUUID();
  studentA = await createUser({
    email: `sec-a-${stamp}@gmail.com`,
    role: 'student',
    fullName: 'Security Test A',
    classId,
    semesterId,
  });
  studentB = await createUser({
    email: `sec-b-${stamp}@gmail.com`,
    role: 'student',
    fullName: 'Security Test B',
    classId,
    semesterId,
  });
  noClassStudent = await createUser({
    email: `sec-noclass-${stamp}@gmail.com`,
    role: 'student',
    fullName: 'Security Test No Class',
  });
  classChanger = await createUser({
    email: `sec-class-${stamp}@gmail.com`,
    role: 'student',
    fullName: 'Security Test Classroom',
  });

  if (subjectId) {
    const assignment = unwrap<any>(
      await apiCall('/api/catalog/assignments', {
        token: adminToken,
        method: 'POST',
        body: {
          title: `Security test ${stamp}`,
          description: 'Assignment isolation test',
          classId,
          studentId: studentA.id,
          subjectId,
          chapterId: null,
          topicIds: [],
          questionCount: 4,
          isActive: true,
        },
      }),
    );
    assignmentId = assignment.id;
    const started = unwrap<any>(
      await apiCall('/api/attempts', {
        token: studentA.token,
        method: 'POST',
        body: { questionCount: 4, assignmentId },
      }),
    );
    attemptId = started.id;
  }

  const settings = unwrap<any>(await apiCall('/api/admin/settings', { token: adminToken }));
  allowedDomains = settings?.allowedEmailDomains ?? [];
  if (allowedDomains.length > 0) {
    foreignDomainUser = await createUser({
      email: `sec-domain-${stamp}@notallowed.invalid`,
      role: 'student',
      fullName: 'Security Test Domain',
    });
  }

  ready = true;
}, 180_000);

afterAll(async () => {
  if (attemptId) {
    await dbExec('delete from public.attempts where id = $1::uuid', [attemptId]).catch(() => 0);
  }
  if (assignmentId) {
    await apiCall(`/api/catalog/assignments/${assignmentId}`, {
      token: adminToken,
      method: 'DELETE',
    }).catch(() => {});
  }
  for (const user of [studentA, studentB, noClassStudent, classChanger, foreignDomainUser]) {
    if (user) await deleteUser(user.id);
  }
});

describe.skipIf(!integrationConfigured)('API authentication and authorization', () => {
  test('protected routes reject missing and forged tokens', async () => {
    if (!ready) return;
    const protectedPaths = [
      '/api/auth/me',
      '/api/auth/users',
      '/api/catalog/assignments',
      '/api/attempts/active',
      '/api/admin/settings',
      '/api/admin/enrollment-codes',
    ];

    for (const path of protectedPaths) {
      const anonymous = await apiCall(path);
      expect(anonymous.status).toBe(401);
      const forged = await apiCall(path, { token: 'not-a-real-token' });
      expect(forged.status).toBe(401);
    }
  });

  test('students cannot reach admin-only routes or mutate the catalog', async () => {
    if (!ready) return;
    expect((await apiCall('/api/auth/users', { token: studentA.token })).status).toBe(403);
    expect((await apiCall('/api/catalog/assignments', { token: studentA.token })).status).toBe(403);
    expect((await apiCall('/api/admin/settings', { token: studentA.token })).status).toBe(403);
    expect(
      (
        await apiCall('/api/admin/settings', {
          token: studentA.token,
          method: 'PATCH',
          body: { allowedEmailDomains: [] },
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await apiCall('/api/quiz/admin/stats', {
          token: studentA.token,
        })
      ).status,
    ).toBe(403);

    const write = await apiCall('/api/catalog/subjects', {
      token: studentA.token,
      method: 'POST',
      body: { slug: 'hacked', name: 'Hacked', description: '' },
    });
    expect(write.status).toBe(403);
  });

  test('students cannot write midterms or enumerate other classes', async () => {
    if (!ready) return;
    const fakeId = crypto.randomUUID();
    const body = {
      semesterId,
      code: `hacked-${fakeId}`,
      name: 'Hacked Midterm',
      position: 999,
      isActive: true,
      subjectIds: subjectId ? [subjectId] : [],
      chapterIds: [],
    };

    expect(
      (
        await apiCall('/api/catalog/midterms', {
          token: studentA.token,
          method: 'POST',
          body,
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await apiCall(`/api/catalog/midterms/${fakeId}`, {
          token: studentA.token,
          method: 'PATCH',
          body: { name: 'Hacked' },
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await apiCall(`/api/catalog/midterms/${fakeId}`, {
          token: studentA.token,
          method: 'DELETE',
        })
      ).status,
    ).toBe(403);

    const mineResponse = await apiCall('/api/catalog/midterms', { token: studentA.token });
    expect(mineResponse.status).toBe(200);
    const mine = unwrap<any[]>(mineResponse);
    expect(Array.isArray(mine)).toBe(true);
    expect(mine.every((item) => item.semesterId === semesterId)).toBe(true);

    const forgedResponse = await apiCall(
      `/api/catalog/midterms?semesterId=${crypto.randomUUID()}`,
      { token: studentA.token },
    );
    expect(forgedResponse.status).toBe(200);
    const forgedFilter = unwrap<any[]>(forgedResponse);
    expect(forgedFilter.every((item) => item.semesterId === semesterId)).toBe(true);
  });

  test('admin can create, update and delete a midterm', async () => {
    if (!ready) return;
    const existingResponse = await apiCall('/api/catalog/midterms', { token: adminToken });
    expect(existingResponse.status).toBe(200);
    const template = unwrap<any[]>(existingResponse)[0];
    if (!template) return;

    const createdCode = `it-${crypto.randomUUID().slice(0, 8)}`;
    let createdId = '';
    try {
      const createdResponse = await apiCall('/api/catalog/midterms', {
        token: adminToken,
        method: 'POST',
        body: {
          semesterId: template.semesterId,
          code: createdCode,
          name: 'Integration midterm',
          position: 99,
          isActive: false,
          subjectIds: template.subjectIds,
          chapterIds: template.chapterIds,
        },
      });
      expect(createdResponse.status).toBe(201);
      const created = unwrap<any>(createdResponse);
      createdId = created.id;
      expect(created.subjectIds.length).toBe(template.subjectIds.length);
      expect(created.chapterIds.length).toBe(template.chapterIds.length);

      const updatedResponse = await apiCall(`/api/catalog/midterms/${createdId}`, {
        token: adminToken,
        method: 'PATCH',
        // Keep the test midterm inactive: activating it would replace the
        // live current midterm if cleanup is interrupted.
        body: { name: 'Integration midterm updated', isActive: false, chapterIds: [] },
      });
      expect(updatedResponse.status).toBe(200);
      const updated = unwrap<any>(updatedResponse);
      expect(updated.name).toBe('Integration midterm updated');
      expect(updated.isActive).toBe(false);
      expect(updated.chapterIds).toEqual([]);

      const listedResponse = await apiCall('/api/catalog/midterms', { token: adminToken });
      expect(listedResponse.status).toBe(200);
      expect(unwrap<any[]>(listedResponse).some((item) => item.id === createdId)).toBe(true);
    } finally {
      if (createdId) {
        expect(
          (
            await apiCall(`/api/catalog/midterms/${createdId}`, {
              token: adminToken,
              method: 'DELETE',
            })
          ).status,
        ).toBe(204);
      }
    }
    // Live Supabase writes are latency-bound; the default 5s cap is too tight
    // for the list -> create -> patch -> list -> delete round trips above.
  }, 30_000);

  test('a student cannot switch classes after the initial selection', async () => {
    if (!ready || !otherClassId) return;
    const first = await apiCall('/api/catalog/me/classroom', {
      token: classChanger.token,
      method: 'PATCH',
      body: { semesterId, classId },
    });
    expect(first.status).toBe(200);

    const hijack = await apiCall('/api/catalog/me/classroom', {
      token: classChanger.token,
      method: 'PATCH',
      body: { semesterId, classId: otherClassId },
    });
    expect(hijack.status).toBe(403);
  });

  test('blocked users are denied immediately and unblocking restores access', async () => {
    if (!ready) return;
    const blocked = await apiCall(`/api/auth/users/${studentA.id}/block`, {
      token: adminToken,
      method: 'PATCH',
      body: { blocked: true, reason: 'security regression test' },
    });
    expect(blocked.status).toBe(200);

    expect((await apiCall('/api/auth/me', { token: studentA.token })).status).toBe(403);
    expect(
      (await apiCall('/api/auth/logout', { token: studentA.token, method: 'POST' })).status,
    ).toBe(403);
    expect((await apiCall('/api/attempts/active', { token: studentA.token })).status).toBe(403);
    expect((await apiCall('/api/catalog/assignments/mine', { token: studentA.token })).status).toBe(
      403,
    );

    const unblocked = await apiCall(`/api/auth/users/${studentA.id}/block`, {
      token: adminToken,
      method: 'PATCH',
      body: { blocked: false },
    });
    expect(unblocked.status).toBe(200);
    expect((await apiCall('/api/auth/me', { token: studentA.token })).status).toBe(200);
  });

  test('email domain allowlist blocks students but never blocks admins', async () => {
    if (!ready || !foreignDomainUser) return;
    expect((await apiCall('/api/auth/me', { token: foreignDomainUser.token })).status).toBe(403);
    expect((await apiCall('/api/auth/me', { token: adminToken })).status).toBe(200);
  });
});

describe.skipIf(!integrationConfigured)('Quiz data isolation', () => {
  test('an assignment cannot be started by another student or an unassigned class', async () => {
    if (!ready || !assignmentId) return;
    expect(
      (
        await apiCall('/api/attempts', {
          token: studentB.token,
          method: 'POST',
          body: { questionCount: 4, assignmentId },
        })
      ).status,
    ).toBe(403);

    expect(
      (
        await apiCall('/api/attempts', {
          token: noClassStudent.token,
          method: 'POST',
          body: { questionCount: 4, subjectId },
        })
      ).status,
    ).toBe(403);
  });

  test('learning features are locked until a student joins a class', async () => {
    if (!ready) return;

    const lockedPaths = [
      '/api/quiz/blueprint',
      '/api/quiz/practice?count=1',
      '/api/catalog/subjects',
      '/api/catalog/chapters',
      '/api/catalog/topics',
      '/api/catalog/questions',
      '/api/catalog/assignments/mine',
      '/api/catalog/midterms',
      '/api/analytics/me/report',
      '/api/attempts/active',
    ];
    for (const path of lockedPaths) {
      expect((await apiCall(path, { token: noClassStudent.token })).status).toBe(403);
    }

    // Guests need a verified class code, not an account. Without one the API
    // answers 403 (class access) rather than 401 (authentication).
    expect((await apiCall('/api/quiz/practice?count=1')).status).toBe(403);
    expect((await apiCall('/api/quiz/blueprint')).status).toBe(403);
    expect(
      (
        await apiCall('/api/enrollment/verify', {
          method: 'POST',
          body: { code: 'not-a-real-code' },
        })
      ).status,
    ).toBe(403);

    // Classroom discovery stays available so the student can enrol.
    expect((await apiCall('/api/catalog/semesters', { token: noClassStudent.token })).status).toBe(
      200,
    );
    expect((await apiCall('/api/catalog/classes', { token: noClassStudent.token })).status).toBe(
      200,
    );

    // Admins keep access without being enrolled.
    expect((await apiCall('/api/quiz/blueprint', { token: adminToken })).status).toBe(200);
  }, 30_000);

  test('students cannot read, edit, or submit another student’s attempt', async () => {
    if (!ready || !attemptId) return;
    expect((await apiCall(`/api/attempts/${attemptId}`, { token: studentB.token })).status).toBe(
      403,
    );
    expect(
      (
        await apiCall(`/api/attempts/${attemptId}/progress`, {
          token: studentB.token,
          method: 'PUT',
          body: { answers: [] },
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await apiCall(`/api/attempts/${attemptId}/submit`, {
          token: studentB.token,
          method: 'POST',
          body: { answers: [] },
        })
      ).status,
    ).toBe(403);
  });

  test('a partial assignment update preserves its scope and question count', async () => {
    if (!ready || !assignmentId) return;
    const patched = unwrap<any>(
      await apiCall(`/api/catalog/assignments/${assignmentId}`, {
        token: adminToken,
        method: 'PATCH',
        body: { title: 'Security test scoped title' },
      }),
    );
    expect(patched.title).toBe('Security test scoped title');

    const assignments = unwrap<any[]>(
      await apiCall('/api/catalog/assignments', { token: adminToken }),
    );
    const stored = assignments.find((item) => item.id === assignmentId);
    expect(stored?.questionCount).toBe(4);
    expect(stored?.studentId).toBe(studentA.id);
    expect(stored?.classId).toBe(classId);
    expect(stored?.topicIds).toEqual([]);
  });

  test('malformed identifiers and oversized input are rejected, not trusted', async () => {
    if (!ready) return;
    expect(
      (
        await apiCall('/api/catalog/chapters?subjectId=%27%20OR%201%3D1', {
          token: adminToken,
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await apiCall('/api/attempts', {
          token: studentA.token,
          method: 'POST',
          body: { questionCount: 999 },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await apiCall('/api/catalog/assignments', {
          token: adminToken,
          method: 'POST',
          body: { title: 'x', classId: 'not-a-uuid', subjectId },
        })
      ).status,
    ).toBe(400);
  });
});
