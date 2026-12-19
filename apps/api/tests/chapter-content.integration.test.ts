import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { createCatalogRoutes } from '../modules/catalog/presentation/catalog.routes';
import {
  apiBase,
  apiCall,
  apiHealthy,
  createUser,
  deleteUser,
  integrationConfigured,
  unwrap,
} from './helpers/integration';
import { ensureAdminSession, seedCatalog } from './helpers/seed';

/**
 * Route wiring is covered offline. Live tests are opt-in via
 * CATALOG_CONTENT_INTEGRATION=1 so `bun test` never touches the user's
 * running dev API (localhost:8000) or a shared database by default.
 */
const liveContentTests = process.env.CATALOG_CONTENT_INTEGRATION === '1';

interface User {
  id: string;
  token: string;
}

let ready = false;
let adminToken = '';
let student: User | undefined;
let chapterId = '';
const createdContentIds: string[] = [];
const createdFolderIds: string[] = [];

beforeAll(async () => {
  if (!liveContentTests || !integrationConfigured) return;
  // A plain `bun test` has no API_BASE_URL and skips; an explicit live run must
  // fail loudly instead of passing with zero assertions.
  if (process.env.API_BASE_URL && !(await apiHealthy())) {
    throw new Error(
      `CATALOG_CONTENT_INTEGRATION=1 but the API at ${apiBase} is not healthy; refusing to pass without running the live cases.`,
    );
  }

  await seedCatalog();
  adminToken = await ensureAdminSession();
  const classes = unwrap<any[]>(await apiCall('/api/catalog/classes', { token: adminToken }));
  const classroom = classes.find((item) => item.isActive) ?? classes[0];
  if (!classroom) return;

  const subjects = unwrap<any[]>(
    await apiCall(`/api/catalog/subjects?classId=${classroom.id}`, { token: adminToken }),
  );
  const subjectId = subjects[0]?.id;
  if (!subjectId) return;

  const chapters = unwrap<any[]>(
    await apiCall(`/api/catalog/chapters?subjectId=${subjectId}`, { token: adminToken }),
  );
  chapterId = chapters[0]?.id ?? '';
  if (!chapterId) return;

  const stamp = crypto.randomUUID();
  student = await createUser({
    email: `content-${stamp}@gmail.com`,
    role: 'student',
    fullName: 'Chapter Content Test Student',
    classId: classroom.id,
    semesterId: classroom.semesterId,
  });
  ready = true;
}, 180_000);

afterAll(async () => {
  if (!ready) return;
  for (const id of createdContentIds) {
    await apiCall(`/api/catalog/content/${id}`, { token: adminToken, method: 'DELETE' }).catch(
      () => {},
    );
  }
  for (const id of createdFolderIds) {
    await apiCall(`/api/catalog/content/folders/${id}`, {
      token: adminToken,
      method: 'DELETE',
    }).catch(() => {});
  }
  if (student) await deleteUser(student.id).catch(() => {});
});

describe('chapter content routes', () => {
  test('zip upload and binary download endpoints are registered', () => {
    const routes = createCatalogRoutes({} as never);
    const registered = routes.routes.map((route) => `${route.method} ${route.path}`);
    expect(registered).toContain('POST /chapters/:id/content/zip');
    expect(registered).toContain('GET /content/:id/download');
    expect(registered).toContain('GET /chapters/:id/content/folders');
    expect(registered).toContain('POST /chapters/:id/content/folders');
    expect(registered).toContain('PATCH /content/folders/:id');
    expect(registered).toContain('DELETE /content/folders/:id');
    expect(registered).toContain('PATCH /content/:id/folder');
  });
});

describe.skipIf(!liveContentTests || !integrationConfigured)(
  'chapter content (opt-in live)',
  () => {
    test('admin can create link/note content and list it', async () => {
      if (!ready) return;
      const stamp = crypto.randomUUID().slice(0, 8);
      for (const kind of ['link', 'note'] as const) {
        const response = await apiCall(`/api/catalog/chapters/${chapterId}/content/link`, {
          token: adminToken,
          method: 'POST',
          body: {
            title: `Content test ${kind} ${stamp}`,
            kind,
            url: kind === 'link' ? 'https://example.com' : undefined,
          },
        });
        expect(response.status).toBe(201);
        const created = unwrap<any>(response);
        expect(created.kind).toBe(kind);
        createdContentIds.push(created.id);
      }

      const listed = await apiCall(`/api/catalog/chapters/${chapterId}/content`, {
        token: adminToken,
      });
      expect(listed.status).toBe(200);
      const items = unwrap<any[]>(listed);
      expect(createdContentIds.every((id) => items.some((item) => item.id === id))).toBe(true);
    });

    test('students cannot create or delete content', async () => {
      if (!ready || !student) return;
      expect(
        (
          await apiCall(`/api/catalog/chapters/${chapterId}/content/link`, {
            token: student.token,
            method: 'POST',
            body: { title: 'Forbidden content', kind: 'note' },
          })
        ).status,
      ).toBe(403);
      expect(
        (
          await apiCall(`/api/catalog/content/${crypto.randomUUID()}`, {
            token: student.token,
            method: 'DELETE',
          })
        ).status,
      ).toBe(403);
    });

    test('downloads require authentication', async () => {
      if (!ready) return;
      const anonymous = await apiCall(
        `/api/catalog/content/${createdContentIds[0] ?? crypto.randomUUID()}/download`,
      );
      // Class content is gated by class access, not just sign-in: a guest with
      // no verified enrollment code gets 403.
      expect(anonymous.status).toBe(403);
    });

    test('admin can create folders, file content inside them, move and delete them', async () => {
      if (!ready) return;
      const stamp = crypto.randomUUID().slice(0, 8);
      const folderResponse = await apiCall(`/api/catalog/chapters/${chapterId}/content/folders`, {
        token: adminToken,
        method: 'POST',
        body: { name: `Week ${stamp}` },
      });
      expect(folderResponse.status).toBe(201);
      const folder = unwrap<any>(folderResponse);
      createdFolderIds.push(folder.id);

      const duplicate = await apiCall(`/api/catalog/chapters/${chapterId}/content/folders`, {
        token: adminToken,
        method: 'POST',
        body: { name: `week ${stamp}` },
      });
      expect(duplicate.status).toBe(409);

      const linkResponse = await apiCall(`/api/catalog/chapters/${chapterId}/content/link`, {
        token: adminToken,
        method: 'POST',
        body: {
          title: `Folder note ${stamp}`,
          kind: 'note',
          folderId: folder.id,
        },
      });
      expect(linkResponse.status).toBe(201);
      const link = unwrap<any>(linkResponse);
      createdContentIds.push(link.id);
      expect(link.folderId).toBe(folder.id);

      const folders = await apiCall(`/api/catalog/chapters/${chapterId}/content/folders`, {
        token: adminToken,
      });
      expect(folders.status).toBe(200);
      expect(unwrap<any[]>(folders).some((item) => item.id === folder.id)).toBe(true);

      const renamed = await apiCall(`/api/catalog/content/folders/${folder.id}`, {
        token: adminToken,
        method: 'PATCH',
        body: { name: `Renamed ${stamp}` },
      });
      expect(renamed.status).toBe(200);
      expect(unwrap<any>(renamed).name).toBe(`Renamed ${stamp}`);

      const moved = await apiCall(`/api/catalog/content/${link.id}/folder`, {
        token: adminToken,
        method: 'PATCH',
        body: { folderId: null },
      });
      expect(moved.status).toBe(200);
      expect(unwrap<any>(moved).folderId).toBeNull();

      const removed = await apiCall(`/api/catalog/content/folders/${folder.id}`, {
        token: adminToken,
        method: 'DELETE',
      });
      expect(removed.status).toBe(204);
      createdFolderIds.pop();

      if (student) {
        const forbidden = await apiCall(`/api/catalog/chapters/${chapterId}/content/folders`, {
          token: student.token,
          method: 'POST',
          body: { name: `Student ${stamp}` },
        });
        expect(forbidden.status).toBe(403);
      }
    });

    test('zip uploads reject an invalid MIME type', async () => {
      if (!ready) return;
      const form = new FormData();
      form.set('title', 'Invalid archive');
      // Bun/Hono derives the part type from the filename, so a `.zip` name would
      // arrive as application/zip. Use a genuinely non-archive upload.
      form.set('file', new File(['not a zip'], 'notes.txt', { type: 'text/plain' }));
      const response = await fetch(`${apiBase}/api/catalog/chapters/${chapterId}/content/zip`, {
        method: 'POST',
        headers: { Cookie: adminToken },
        body: form,
      });
      expect(response.status).toBe(400);
    });
  },
);
