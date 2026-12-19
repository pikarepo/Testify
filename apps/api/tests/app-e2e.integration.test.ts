import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import {
  apiCall,
  apiHealthy,
  createUser,
  dbExec,
  dbQuery,
  integrationConfigured,
  unwrap,
} from './helpers/integration';
import { ensureAdminSession, seedCatalog } from './helpers/seed';

/** End-to-end flows against the running API, real Postgres, and local storage. */

let ready = false;
let adminToken = '';
let studentToken = '';
let studentId = '';
let chapterId = '';
let attemptId = '';
const contentIds: string[] = [];
const folderIds: string[] = [];

beforeAll(async () => {
  if (!integrationConfigured || !(await apiHealthy())) return;
  await seedCatalog();
  adminToken = await ensureAdminSession();

  const classroom = await dbQuery<{ id: string; semester_id: string }>(
    'select id::text, semester_id::text from public.classes order by created_at limit 1',
  );
  const chapter = await dbQuery<{ id: string }>('select id::text from public.chapters limit 1');
  chapterId = chapter[0]?.id ?? '';
  if (!classroom[0] || !chapterId) return;

  const student = await createUser({
    email: `e2e-${crypto.randomUUID()}@gmail.com`,
    role: 'student',
    fullName: 'E2E Student',
    classId: classroom[0].id,
    semesterId: classroom[0].semester_id,
  });
  studentId = student.id;
  studentToken = student.token;
  ready = true;
}, 120_000);

afterAll(async () => {
  for (const id of contentIds) {
    await apiCall(`/api/catalog/content/${id}`, { token: adminToken, method: 'DELETE' }).catch(
      () => {},
    );
  }
  for (const id of folderIds) {
    await apiCall(`/api/catalog/content/folders/${id}`, {
      token: adminToken,
      method: 'DELETE',
    }).catch(() => {});
  }
  if (attemptId) {
    await dbExec('delete from public.attempts where id = $1::uuid', [attemptId]).catch(() => 0);
  }
  if (studentId) {
    await dbExec('delete from public.profiles where id = $1::uuid', [studentId]).catch(() => 0);
  }
});

describe.skipIf(!integrationConfigured)('app end to end', () => {
  test('PDF upload into a folder, listing, signed download, and delete round-trip', async () => {
    if (!ready) return;
    const stamp = crypto.randomUUID().slice(0, 8);
    const folderResponse = await apiCall(`/api/catalog/chapters/${chapterId}/content/folders`, {
      token: adminToken,
      method: 'POST',
      body: { name: `E2E folder ${stamp}` },
    });
    expect(folderResponse.status).toBe(201);
    const folder = unwrap<any>(folderResponse);
    folderIds.push(folder.id);

    const bytes = new TextEncoder().encode('%PDF-1.7 e2e content');
    const form = new FormData();
    form.set('title', `E2E notes ${stamp}`);
    form.set('folderId', folder.id);
    form.set('file', new File([bytes], 'notes.pdf', { type: 'application/pdf' }));

    const upload = await fetch(
      `${process.env.API_BASE_URL ?? 'http://localhost:8000'}/api/catalog/chapters/${chapterId}/content`,
      {
        method: 'POST',
        headers: { Cookie: adminToken },
        body: form,
      },
    );
    expect(upload.status).toBe(201);
    const created = unwrap<any>({ status: upload.status, data: await upload.json() });
    contentIds.push(created.id);
    expect(created.folderId).toBe(folder.id);

    const listed = await apiCall(`/api/catalog/chapters/${chapterId}/content`, {
      token: adminToken,
    });
    const item = unwrap<any[]>(listed).find((row) => row.id === created.id);
    expect(item?.url).toContain('/api/catalog/content/signed?token=');
    expect(item?.folderId).toBe(folder.id);

    const folders = await apiCall(`/api/catalog/chapters/${chapterId}/content/folders`, {
      token: adminToken,
    });
    expect(unwrap<any[]>(folders).some((row) => row.id === folder.id)).toBe(true);

    // The signed URL is served through the web origin (same-origin /api).
    const media = await fetch(item.url);
    expect(media.status).toBe(200);
    expect(media.headers.get('content-type')).toBe('application/pdf');
    expect(await media.text()).toBe('%PDF-1.7 e2e content');

    expect(
      (await apiCall(`/api/catalog/content/${created.id}`, { token: adminToken, method: 'DELETE' }))
        .status,
    ).toBe(204);
    contentIds.pop();
    expect((await fetch(item.url)).status).toBe(404);

    expect(
      (
        await apiCall(`/api/catalog/content/folders/${folder.id}`, {
          token: adminToken,
          method: 'DELETE',
        })
      ).status,
    ).toBe(204);
    folderIds.pop();
  }, 30_000);

  test('a student can start and submit an attempt and get a graded result', async () => {
    if (!ready) return;
    const started = await apiCall('/api/attempts', {
      token: studentToken,
      method: 'POST',
      body: { questionCount: 4 },
    });
    expect(started.status).toBe(201);
    const attempt = unwrap<any>(started);
    attemptId = attempt.id;
    expect(attempt.questions.length).toBeGreaterThan(0);

    const submitted = await apiCall(`/api/attempts/${attemptId}/submit`, {
      token: studentToken,
      method: 'POST',
      body: { answers: [] },
    });
    expect(submitted.status).toBe(200);
    const graded = unwrap<any>(submitted);
    expect(graded.total).toBe(4);
    expect(graded.unansweredCount).toBe(4);
    expect(graded.percentage).toBe(0);

    const detail = await apiCall(`/api/attempts/${attemptId}`, { token: studentToken });
    expect(detail.status).toBe(200);
    expect(unwrap<any>(detail).attempt.status).toBe('submitted');
  }, 30_000);

  test('logout revokes the cookie session', async () => {
    if (!ready) return;
    const throwaway = await createUser({
      email: `logout-${crypto.randomUUID()}@gmail.com`,
      role: 'student',
      fullName: 'Logout Student',
    });
    try {
      expect((await apiCall('/api/auth/me', { token: throwaway.token })).status).toBe(200);
      expect(
        (await apiCall('/api/auth/logout', { token: throwaway.token, method: 'POST' })).status,
      ).toBe(204);
      expect((await apiCall('/api/auth/me', { token: throwaway.token })).status).toBe(401);
    } finally {
      await dbExec('delete from public.profiles where id = $1::uuid', [throwaway.id]).catch(
        () => 0,
      );
    }
  });
});
