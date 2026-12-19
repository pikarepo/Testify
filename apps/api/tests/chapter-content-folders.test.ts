import { describe, expect, mock, spyOn, test } from 'bun:test';
import { Hono } from 'hono';
import { registerErrorHandler } from '../errors/error-handler';
import { CatalogAppService } from '../modules/catalog/application/catalog.app.service';

// Keep this unit test independent of the real Better Auth provider, which
// would otherwise hit the database. Mocking the module (instead of spying on
// the shared singleton) avoids cross-test interference under parallel runs.
mock.module('../modules/auth/infrastructure/better-auth.provider', () => ({
  authPort: {
    getSession: async () => null,
    getSessionByToken: async () => null,
    revokeSession: async () => {},
  },
  getAuth: () => ({}),
  auth: {},
}));

const { createCatalogRoutes } = await import('../modules/catalog/presentation/catalog.routes');

const CHAPTER_ONE = '11111111-1111-4111-8111-111111111111';
const CHAPTER_TWO = '22222222-2222-4222-8222-222222222222';
const FOLDER_ONE = '33333333-3333-4333-8333-333333333333';
const FOLDER_TWO = '44444444-4444-4444-8444-444444444444';
const CONTENT_ONE = '55555555-5555-4555-8555-555555555555';
const createdAt = '2026-01-01T00:00:00.000Z';

interface FakeRepository {
  findChapter: (id: string) => Promise<unknown>;
  findFolder: (id: string) => Promise<unknown>;
  findContent: (id: string) => Promise<unknown>;
  createFolder: (input: { chapterId: string; name: string }) => Promise<unknown>;
  updateFolder: (id: string, name: string) => Promise<unknown>;
  deleteFolder: (id: string) => Promise<unknown>;
  createContent: (input: Record<string, unknown>) => Promise<unknown>;
  moveContent: (id: string, folderId: string | null) => Promise<unknown>;
}

function folder(id: string, chapterId: string, name: string) {
  return { id, chapterId, name, createdAt };
}

function content(id: string, chapterId: string, folderId: string | null) {
  return {
    id,
    chapterId,
    folderId,
    title: 'Notes',
    kind: 'note',
    url: null,
    mimeType: null,
    sizeBytes: null,
    createdAt,
  };
}

function makeService(overrides: Partial<FakeRepository> = {}) {
  const folders = new Map<string, ReturnType<typeof folder>>([
    [FOLDER_ONE, folder(FOLDER_ONE, CHAPTER_ONE, 'Week 1')],
    [FOLDER_TWO, folder(FOLDER_TWO, CHAPTER_TWO, 'Week 2')],
  ]);
  const repository: FakeRepository = {
    findChapter: async (id) => (id === CHAPTER_ONE ? { id: CHAPTER_ONE } : null),
    findFolder: async (id) => folders.get(id) ?? null,
    findContent: async (id) =>
      id === CONTENT_ONE ? content(CONTENT_ONE, CHAPTER_ONE, FOLDER_ONE) : null,
    createFolder: async (input) => folder('folder-new', input.chapterId, input.name),
    updateFolder: async (id, name) => {
      const existing = folders.get(id);
      if (!existing) return null;
      return { ...existing, name };
    },
    deleteFolder: async (id) => folders.get(id) ?? null,
    createContent: async (input) => ({
      ...content('content-new', String(input.chapterId), (input.folderId as string | null) ?? null),
      title: String(input.title),
      kind: input.kind,
    }),
    moveContent: async (id, folderId) => ({
      ...content(id, CHAPTER_ONE, folderId),
    }),
    ...overrides,
  };
  return new CatalogAppService(
    repository as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
  );
}

describe('chapter content folders (service)', () => {
  test('creating a folder requires an existing chapter', async () => {
    const service = makeService();
    await expect(service.createFolder(CHAPTER_TWO, 'Week 2')).rejects.toThrow('Chapter not found.');
    const created = await service.createFolder(CHAPTER_ONE, 'Week 1');
    expect(created).toMatchObject({ chapterId: CHAPTER_ONE, name: 'Week 1' });
  });

  test('a link cannot be saved into a folder from another chapter', async () => {
    const createContent = spyOn({ fn: async () => null }, 'fn');
    const service = makeService({ createContent });
    await expect(
      service.createLinkContent({
        chapterId: CHAPTER_ONE,
        title: 'Reading',
        kind: 'link',
        url: 'https://example.com',
        folderId: FOLDER_TWO,
      }),
    ).rejects.toThrow('Content folder not found in this chapter.');
    expect(createContent).not.toHaveBeenCalled();
  });

  test('a file cannot move to a folder from another chapter', async () => {
    const moveContent = spyOn({ fn: async () => null }, 'fn');
    const service = makeService({ moveContent });
    await expect(service.moveContent(CONTENT_ONE, FOLDER_TWO)).rejects.toThrow(
      'Content folder not found in this chapter.',
    );
    expect(moveContent).not.toHaveBeenCalled();
  });

  test('moving content to null puts it back in the chapter root', async () => {
    const service = makeService();
    const moved = await service.moveContent(CONTENT_ONE, null);
    expect(moved.folderId).toBeNull();
  });

  test('renaming or deleting a missing folder reports not found', async () => {
    const service = makeService();
    await expect(
      service.updateFolder('00000000-0000-4000-8000-000000000099', 'New'),
    ).rejects.toThrow('Content folder not found.');
    await expect(service.deleteFolder('00000000-0000-4000-8000-000000000099')).rejects.toThrow(
      'Content folder not found.',
    );
  });
});

describe('chapter content folder routes', () => {
  test('folder routes are registered', () => {
    const routes = createCatalogRoutes({} as never);
    const registered = routes.routes.map((route) => `${route.method} ${route.path}`);
    expect(registered).toContain('GET /chapters/:id/content/folders');
    expect(registered).toContain('POST /chapters/:id/content/folders');
    expect(registered).toContain('PATCH /content/folders/:id');
    expect(registered).toContain('DELETE /content/folders/:id');
    expect(registered).toContain('PATCH /content/:id/folder');
  });

  test('guests cannot list folders or change folder structure', async () => {
    const app = new Hono();
    app.route('/api/catalog', createCatalogRoutes({} as never));
    registerErrorHandler(app);

    const list = await app.request(
      `http://localhost/api/catalog/chapters/${CHAPTER_ONE}/content/folders`,
    );
    expect(list.status).toBe(403);

    const requests: Array<{ method: string; path: string; body?: unknown }> = [
      {
        method: 'POST',
        path: `/chapters/${CHAPTER_ONE}/content/folders`,
        body: { name: 'Week 1' },
      },
      { method: 'PATCH', path: `/content/folders/${FOLDER_ONE}`, body: { name: 'Renamed' } },
      { method: 'DELETE', path: `/content/folders/${FOLDER_ONE}` },
      { method: 'PATCH', path: `/content/${CONTENT_ONE}/folder`, body: { folderId: null } },
    ];
    for (const request of requests) {
      const response = await app.request(`http://localhost/api/catalog${request.path}`, {
        method: request.method,
        headers: request.body ? { 'Content-Type': 'application/json' } : undefined,
        body: request.body ? JSON.stringify(request.body) : undefined,
      });
      expect(response.status).toBe(401);
    }
  });
});
