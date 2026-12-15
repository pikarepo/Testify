import { describe, expect, test } from 'bun:test';
import { Hono } from 'hono';
import type { AppEnv } from '../core/http/app-env';
import { CatalogAppService } from '../modules/catalog/application/catalog.app.service';
import {
  ALL_QUESTION_TYPES,
  normalizeQuestionTypes,
  questionTypeFilterValues,
} from '../modules/catalog/infrastructure/repositories/catalog.repository';
import { CatalogController } from '../modules/catalog/presentation/catalog.controller';

function listService(role: string) {
  const captured: { scope?: Record<string, unknown>; options?: Record<string, unknown> } = {};
  const repository = {
    listQuestions: async () => [
      {
        id: 'q1',
        subjectId: 'subject-1',
        chapterId: 'chapter-1',
        topicId: 'topic-1',
        prompt: 'Prompt?',
        concept: '',
        difficulty: 'easy',
        type: 'direct',
        questionKind: 'mcq',
        options: [],
        correctOption: 2,
        expectedAnswer: 'secret',
        answerHint: 'hint',
        position: 1,
      },
    ],
  };
  const real = new CatalogAppService(
    repository as never,
    {} as never,
    {} as never,
    { list: async () => ({}), listForQuestions: async () => [] } as never,
    {} as never,
  );
  const service = {
    listQuestions: async (scope: Record<string, unknown>, options?: Record<string, unknown>) => {
      captured.scope = scope;
      captured.options = options;
      return real.listQuestions(scope as never, options as never);
    },
  };
  const controller = new CatalogController(service as never);
  const app = new Hono<AppEnv>();
  app.use('*', async (c, next) => {
    c.set('profile', { role } as never);
    await next();
  });
  app.get('/questions', controller.listQuestions);
  return { app, captured };
}

describe('catalog question type filters (offline)', () => {
  test('CSV types reach the service; students get no grading fields', async () => {
    const { app, captured } = listService('student');
    const response = await app.request(
      'http://localhost/questions?types=direct,application&questionKinds=mcq&difficultyMode=easy',
    );
    expect(response.status).toBe(200);
    expect(captured.scope?.types).toEqual(['direct', 'application']);
    expect(captured.scope?.difficultyMode).toBe('easy');
    expect(captured.options?.includeAnswers).toBe(false);
    const body = (await response.json()) as { data: Array<Record<string, unknown>> };
    expect(body.data[0]?.type).toBe('direct');
    expect(body.data[0]?.prompt).toBe('Prompt?');
    for (const key of ['correctOption', 'expectedAnswer', 'answerHint']) {
      expect(body.data[0]).not.toHaveProperty(key);
    }
  });

  test('admins keep grading fields and the question style', async () => {
    const { app, captured } = listService('admin');
    const response = await app.request('http://localhost/questions?types=direct');
    expect(captured.scope?.types).toEqual(['direct']);
    expect(captured.options?.includeAnswers).toBe(true);
    const body = (await response.json()) as { data: Array<Record<string, unknown>> };
    expect(body.data[0]?.type).toBe('direct');
    expect(body.data[0]?.correctOption).toBe(2);
    expect(body.data[0]?.expectedAnswer).toBe('secret');
  });

  test('the normalizers include five styles and map diect to direct', () => {
    expect(ALL_QUESTION_TYPES).toEqual([
      'conceptual',
      'scenario',
      'application',
      'analytical',
      'direct',
    ]);
    expect(normalizeQuestionTypes('diect,direct')).toEqual(['direct']);
    expect(questionTypeFilterValues('diect')).toEqual(expect.arrayContaining(['direct', 'diect']));
  });

  test('service create/update/list carry types; omission preserves the saved scope', async () => {
    const stored: Array<Record<string, unknown>> = [];
    const assignments = {
      list: async () => stored.map((row) => ({ ...row })),
      findById: async (id: string) => stored.find((row) => row.id === id) ?? null,
      save: async (rows: Array<Record<string, unknown>>) => {
        stored.splice(0, stored.length, ...rows.map((row) => ({ ...row })));
      },
    };
    const catalog = {
      findClass: async () => ({ id: 'class-1', semesterId: 'sem-1', isActive: true }),
      findSubject: async () => ({ id: 'subject-1', isActive: true }),
      isSubjectAssigned: async () => true,
      listTopics: async () => [],
      listClasses: async () => [],
      listSubjects: async () => [],
      listUserNames: async () => [],
      findChapter: async () => null,
      findUserClass: async () => ({ classId: 'class-1', semesterId: 'sem-1' }),
      findUserClasses: async (ids: readonly string[]) =>
        new Map(ids.map((id) => [id, { classId: 'class-1', semesterId: 'sem-1' }])),
    };
    const midterms = { list: async () => [], findById: async () => null };
    const service = new CatalogAppService(
      catalog as never,
      {} as never,
      assignments as never,
      {} as never,
      midterms as never,
    );
    const created = (await service.createAssignment('actor-1', {
      title: 'Style quiz',
      classId: 'class-1',
      subjectId: 'subject-1',
      questionCount: 5,
      types: ['diect', 'scenario'],
    } as never)) as unknown as { id: string; types?: string[] };
    expect(created.types).toEqual(['direct', 'scenario']);
    expect(stored[0]?.types).toEqual(['direct', 'scenario']);

    const renamed = await service.updateAssignment(created.id, { title: 'Renamed' } as never);
    expect((renamed as { types?: string[] }).types).toEqual(['direct', 'scenario']);
    const allStyles = ['conceptual', 'scenario', 'application', 'analytical', 'direct'];
    const cleared = await service.updateAssignment(created.id, { types: [] } as never);
    expect((cleared as { types?: string[] }).types).toEqual(allStyles);
    const nulled = await service.updateAssignment(created.id, { types: null } as never);
    expect((nulled as { types?: string[] }).types).toEqual(allStyles);
    const createdWithoutTypes = await service.createAssignment('actor-1', {
      title: 'All styles quiz',
      classId: 'class-1',
      subjectId: 'subject-1',
      questionCount: 5,
    } as never);
    expect((createdWithoutTypes as { types?: string[] }).types).toEqual(allStyles);
    expect(stored[1]?.types).toEqual(allStyles);
    const listed = await service.listAssignments();
    expect((listed[0] as { types?: string[] }).types).toEqual(allStyles);
  });

  test('createAssignment forwards raw types before the shared DTO carries them', async () => {
    let captured: Record<string, unknown> = {};
    const service = {
      createAssignment: async (_actor: string, input: Record<string, unknown>) => {
        captured = input;
        return { id: 'assignment-2', ...input };
      },
    };
    const controller = new CatalogController(service as never);
    const app = new Hono<AppEnv>();
    app.use('*', async (c, next) => {
      c.set('userId', 'actor-1');
      c.set('profile', { role: 'admin' } as never);
      await next();
    });
    app.post('/assignments', controller.createAssignment);
    const response = await app.request('http://localhost/assignments', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        title: 'Styles quiz',
        classId: '11111111-1111-4111-8111-111111111111',
        subjectId: '22222222-2222-4222-8222-222222222222',
        types: 'diect,direct',
      }),
    });
    expect(response.status).toBe(201);
    expect(captured.types).toEqual(['diect', 'direct']);
  });
});
