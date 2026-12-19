import { afterEach, describe, expect, spyOn, test } from 'bun:test';
import type { ProfileSnapshot } from 'app-domain';
import type {
  CatalogChapter,
  CatalogQuestion,
  CatalogTopic,
  ChapterContent,
  ClassRoom,
  Midterm,
  Subject,
} from 'app-shared';
import { Hono } from 'hono';
import type { AppEnv } from '../core/http/app-env';
import { registerErrorHandler } from '../errors/error-handler';
import { CatalogAppService } from '../modules/catalog/application/catalog.app.service';
import type { CatalogRepository } from '../modules/catalog/infrastructure/repositories/catalog.repository';
import { contentStorage } from '../modules/catalog/infrastructure/storage/local-content-storage';
import { CatalogController } from '../modules/catalog/presentation/catalog.controller';
import { createCatalogRoutes } from '../modules/catalog/presentation/catalog.routes';

const SEMESTER = '11111111-1111-4111-8111-111111111111';
const CLASS_A = '22222222-2222-4222-8222-222222222222';
const CLASS_B = '33333333-3333-4333-8333-333333333333';
const PHYSICS = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const MATH = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const CHEM = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const CH_PHYSICS = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const CH_MATH = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const CH_CHEM = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
const TOPIC_PHYSICS = '10101010-1010-4010-8010-101010101010';
const TOPIC_CHEM = '20202020-2020-4020-8020-202020202020';
const CONTENT_PHYSICS = '30303030-3030-4030-8030-303030303030';
const CONTENT_CHEM = '40404040-4040-4040-8040-404040404040';
const MIDTERM = '50505050-5050-4050-8050-505050505050';

const student: ProfileSnapshot = {
  id: 'student-a',
  email: 'a@example.edu',
  fullName: 'Student A',
  role: 'student',
  createdAt: '2026-01-01T00:00:00.000Z',
  classId: CLASS_A,
  semesterId: SEMESTER,
};
const admin: ProfileSnapshot = { ...student, id: 'admin', role: 'admin', classId: null };

const subjects: Subject[] = [
  { id: PHYSICS, slug: 'physics', name: 'Physics', description: '', isActive: true },
  { id: MATH, slug: 'math', name: 'Math', description: '', isActive: true },
  { id: CHEM, slug: 'chem', name: 'Chemistry', description: '', isActive: true },
];
const assignmentByClass: Record<string, string[]> = {
  [CLASS_A]: [PHYSICS, MATH],
  [CLASS_B]: [CHEM],
};
const classes: ClassRoom[] = [
  { id: CLASS_A, code: 'a', name: 'A', semesterId: SEMESTER, isActive: true },
  { id: CLASS_B, code: 'b', name: 'B', semesterId: SEMESTER, isActive: true },
];
const chapters: CatalogChapter[] = [
  {
    id: CH_PHYSICS,
    subjectId: PHYSICS,
    title: 'Motion',
    description: '',
    position: 1,
    weightPercent: 100,
  },
  {
    id: CH_MATH,
    subjectId: MATH,
    title: 'Algebra',
    description: '',
    position: 2,
    weightPercent: 100,
  },
  {
    id: CH_CHEM,
    subjectId: CHEM,
    title: 'Atoms',
    description: '',
    position: 3,
    weightPercent: 100,
  },
];
const topics: CatalogTopic[] = [
  {
    id: TOPIC_PHYSICS,
    chapterId: CH_PHYSICS,
    title: 'Kinematics',
    description: '',
    position: 1,
    weightPercent: 100,
  },
  {
    id: TOPIC_CHEM,
    chapterId: CH_CHEM,
    title: 'Bonding',
    description: '',
    position: 1,
    weightPercent: 100,
  },
];
const questions = [
  {
    id: '60101010-1010-4010-8010-101010101010',
    subjectId: PHYSICS,
    chapterId: CH_PHYSICS,
    topicId: TOPIC_PHYSICS,
    prompt: 'In scope?',
    concept: 'motion',
    difficulty: 'moderate',
    type: 'conceptual',
    questionKind: 'mcq',
    options: ['a', 'b', 'c', 'd'],
    correctOption: 2,
    position: 1,
  },
  {
    id: '70101010-1010-4010-8010-101010101010',
    subjectId: CHEM,
    chapterId: CH_CHEM,
    topicId: TOPIC_CHEM,
    prompt: 'Cross-class secret?',
    concept: 'bonding',
    difficulty: 'moderate',
    type: 'conceptual',
    questionKind: 'mcq',
    options: ['a', 'b', 'c', 'd'],
    correctOption: 1,
    position: 1,
  },
] as CatalogQuestion[];

type ContentRow = ChapterContent & { storagePath: string | null };
const contents: ContentRow[] = [
  {
    id: CONTENT_PHYSICS,
    chapterId: CH_PHYSICS,
    folderId: null,
    title: 'Class A notes',
    kind: 'pdf',
    url: 'https://example.test/a',
    mimeType: 'application/pdf',
    sizeBytes: 10,
    storagePath: 'a/notes.pdf',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: CONTENT_CHEM,
    chapterId: CH_CHEM,
    folderId: null,
    title: 'Class B secret',
    kind: 'pdf',
    url: 'https://example.test/b',
    mimeType: 'application/pdf',
    sizeBytes: 10,
    storagePath: 'b/secret.pdf',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
];

const midterms: Midterm[] = [
  {
    id: MIDTERM,
    semesterId: SEMESTER,
    code: 'mid-1',
    name: 'Midterm 1',
    position: 1,
    isActive: true,
    subjectIds: [PHYSICS],
    chapterIds: [CH_PHYSICS],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
];

const bytes = new Uint8Array([0x25, 0x50, 0x44, 0x46]).buffer;
const restorers: Array<() => void> = [];

afterEach(() => {
  for (const restore of restorers.splice(0)) restore();
});

/** Fake repository/middleware harness: no Supabase or network access. */
function harness(profile: ProfileSnapshot | undefined = student) {
  const calls: {
    listContents: Array<[string, readonly string[] | undefined]>;
    findContent: Array<[string, readonly string[] | undefined]>;
    listQuestions: Array<Record<string, unknown>>;
  } = { listContents: [], findContent: [], listQuestions: [] };

  const repository = {
    listClasses: async () => classes,
    listSubjects: async (classId?: string) =>
      subjects.filter(
        (subject) => !classId || (assignmentByClass[classId] ?? []).includes(subject.id),
      ),
    findClass: async (id: string) => classes.find((item) => item.id === id) ?? null,
    listChapters: async (subjectId: string) =>
      chapters.filter((chapter) => chapter.subjectId === subjectId),
    listChaptersInSubjects: async (subjectIds: readonly string[]) =>
      chapters.filter((chapter) => subjectIds.includes(chapter.subjectId)),
    listTopics: async (chapterId?: string, subjectId?: string) =>
      topics.filter(
        (topic) =>
          (!chapterId || topic.chapterId === chapterId) &&
          (!subjectId ||
            chapters.some((c) => c.id === topic.chapterId && c.subjectId === subjectId)),
      ),
    listTopicsInChapters: async (chapterIds: readonly string[]) =>
      topics.filter((topic) => chapterIds.includes(topic.chapterId)),
    listQuestions: async (scope: Record<string, unknown>) => {
      calls.listQuestions.push(scope);
      const subjectIds =
        (scope.subjectIds as string[] | undefined) ??
        (scope.subjectId ? [scope.subjectId as string] : subjects.map((s) => s.id));
      return questions.filter(
        (question) =>
          subjectIds.includes(question.subjectId) &&
          (!scope.chapterIds || (scope.chapterIds as string[]).includes(question.chapterId)) &&
          (!scope.chapterId || question.chapterId === scope.chapterId) &&
          (!scope.topicId || question.topicId === scope.topicId),
      );
    },
    listContents: async (chapterId: string, allowedChapterIds?: readonly string[]) => {
      calls.listContents.push([chapterId, allowedChapterIds]);
      return contents.filter(
        (content) =>
          content.chapterId === chapterId &&
          (!allowedChapterIds || allowedChapterIds.includes(content.chapterId)),
      );
    },
    findContent: async (id: string, allowedChapterIds?: readonly string[]) => {
      calls.findContent.push([id, allowedChapterIds]);
      const content = contents.find((item) => item.id === id);
      return content && (!allowedChapterIds || allowedChapterIds.includes(content.chapterId))
        ? content
        : null;
    },
    getSubjectTree: async (subjectId: string) => ({
      subject: subjects.find((item) => item.id === subjectId)!,
      chapters: chapters
        .filter((chapter) => chapter.subjectId === subjectId)
        .map((chapter) => ({ ...chapter, topics: [], contents: [] })),
    }),
  } as unknown as CatalogRepository;

  const midtermRepo = { list: async () => midterms } as never;
  const service = new CatalogAppService(
    repository,
    {} as never,
    { list: async () => [] } as never,
    { list: async () => ({}), listForQuestions: async () => [] } as never,
    midtermRepo,
  );
  const controller = new CatalogController(service);

  const app = new Hono<AppEnv>();
  app.use('*', async (c, next) => {
    if (profile) {
      c.set('profile', profile);
      c.set('userId', profile.id);
    }
    await next();
  });
  app.get('/catalog/subjects', controller.listSubjects);
  app.get('/catalog/subjects/:id/tree', controller.subjectTree);
  app.get('/catalog/chapters', controller.listChapters);
  app.get('/catalog/topics', controller.listTopics);
  app.get('/catalog/questions', controller.listQuestions);
  app.get('/catalog/chapters/:id/content', controller.listContent);
  app.get('/catalog/content/:id/download', controller.downloadContent);
  app.get('/catalog/assignments/mine', controller.listMyAssignments);
  registerErrorHandler(app as unknown as Hono);

  const signed = spyOn(contentStorage, 'signedUrl').mockResolvedValue(null);
  const download = spyOn(contentStorage, 'download').mockResolvedValue(bytes);
  restorers.push(() => {
    signed.mockRestore();
    download.mockRestore();
  });

  return { app, calls, download };
}

async function data(response: Response): Promise<any[]> {
  expect(response.status).toBe(200);
  return ((await response.json()) as { data: any[] }).data;
}

describe('student catalog scope (offline)', () => {
  test('subjects: caller classId is ignored and only in-scope subjects are returned', async () => {
    const { app } = harness();
    const forged = await app.request(`/catalog/subjects?classId=${CLASS_B}`);
    expect((await data(forged)).map((subject) => subject.id)).toEqual([PHYSICS]);

    const adminApp = harness(admin).app;
    expect(
      (await data(await adminApp.request(`/catalog/subjects?classId=${CLASS_B}`))).map(
        (subject: any) => subject.id,
      ),
    ).toEqual([CHEM]);
  });

  test('chapters: out-of-scope subject ids 404; omitted scope stays inside the class', async () => {
    const { app } = harness();
    expect((await app.request(`/catalog/chapters?subjectId=${CH_CHEM}`)).status).toBe(404);
    expect((await app.request(`/catalog/chapters?subjectId=${MATH}`)).status).toBe(404);
    const rows = await data(await app.request('/catalog/chapters'));
    expect(rows.map((chapter) => chapter.id)).toEqual([CH_PHYSICS]);
    const inClass = await data(await app.request(`/catalog/chapters?subjectId=${PHYSICS}`));
    expect(inClass.map((chapter) => chapter.id)).toEqual([CH_PHYSICS]);
  });

  test('topics: a cross-class chapter id is rejected; class topics still load', async () => {
    const { app } = harness();
    expect((await app.request(`/catalog/topics?chapterId=${CH_CHEM}`)).status).toBe(404);
    const rows = await data(await app.request('/catalog/topics'));
    expect(rows.map((topic) => topic.id)).toEqual([TOPIC_PHYSICS]);
    expect(
      (await data(await app.request(`/catalog/topics?chapterId=${CH_PHYSICS}`))).map(
        (topic) => topic.id,
      ),
    ).toEqual([TOPIC_PHYSICS]);
  });

  test('questions: cross-class ids 404, answers stripped for students, admin filters retained', async () => {
    const { app, calls } = harness();
    expect((await app.request(`/catalog/questions?subjectId=${CHEM}`)).status).toBe(404);
    expect((await app.request(`/catalog/questions?topicId=${TOPIC_CHEM}`)).status).toBe(404);
    const rows = await data(await app.request('/catalog/questions'));
    expect(rows.map((question) => question.subjectId)).toEqual([PHYSICS]);
    expect(JSON.stringify(rows)).not.toContain('correctOption');
    expect(calls.listQuestions[0]?.chapterIds).toEqual([CH_PHYSICS]);

    const adminApp = harness(admin).app;
    const adminRows = await data(await adminApp.request(`/catalog/questions?subjectId=${CHEM}`));
    expect(adminRows[0]?.correctOption).toBe(1);
  });

  test('content: signed URLs, chapter listing and downloads are class-bound', async () => {
    const { app, calls, download } = harness();
    expect((await app.request(`/catalog/chapters/${CH_CHEM}/content`)).status).toBe(404);
    const listed = await data(await app.request(`/catalog/chapters/${CH_PHYSICS}/content`));
    expect(listed.map((content) => content.id)).toEqual([CONTENT_PHYSICS]);
    expect(calls.listContents[0]?.[1]).toEqual([CH_PHYSICS]);

    expect((await app.request(`/catalog/content/${CONTENT_CHEM}/download`)).status).toBe(404);
    const file = await app.request(`/catalog/content/${CONTENT_PHYSICS}/download`);
    expect(file.status).toBe(200);
    expect(await file.arrayBuffer()).toEqual(bytes);
    expect(calls.findContent[1]).toEqual([CONTENT_PHYSICS, [CH_PHYSICS]]);
    expect(download).toHaveBeenCalledWith('a/notes.pdf');
  });

  test('subject tree: cross-class subject 404; in-class tree excludes other chapters', async () => {
    const { app } = harness();
    expect((await app.request(`/catalog/subjects/${CHEM}/tree`)).status).toBe(404);
    const tree = (await (await app.request(`/catalog/subjects/${PHYSICS}/tree`)).json()) as {
      data: { chapters: Array<{ id: string }> };
    };
    expect(tree.data.chapters.map((chapter) => chapter.id)).toEqual([CH_PHYSICS]);
  });

  test('assignments: a midterm id outside the class scope is rejected', async () => {
    const { app } = harness();
    const forged = '60606060-6060-4060-8060-606060606060';
    expect((await app.request(`/catalog/assignments/mine?midtermId=${forged}`)).status).toBe(404);
    expect(await data(await app.request(`/catalog/assignments/mine?midtermId=${MIDTERM}`))).toEqual(
      [],
    );
  });

  test('download route refuses an unverified guest (class access, not sign-in)', async () => {
    const app = new Hono<AppEnv>();
    app.route('/catalog', createCatalogRoutes({} as never));
    registerErrorHandler(app as unknown as Hono);
    const response = await app.request(`/catalog/content/${CONTENT_PHYSICS}/download`);
    expect(response.status).toBe(403);
  });
});
