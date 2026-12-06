import { describe, expect, mock, test } from 'bun:test';
import { Hono } from 'hono';
import type { AppEnv } from '../core/http/app-env';

/** Deterministic guards: no live Supabase, API server, or seeded data needed. */
type Row = Record<string, unknown>;
interface FakeResponse {
  data: Row[] | Row | null;
  error: { code?: string; message?: string } | null;
  count?: number | null;
}
interface Filter {
  op: 'eq' | 'in' | 'not' | 'is';
  column: string;
  value: unknown;
}

class FakeQuery {
  readonly filters: Filter[] = [];
  private columns = '';
  private countRequested = false;
  private operation: 'select' | 'upsert' | 'delete' = 'select';

  constructor(readonly table: string, private readonly db: FakeSupabase) {}

  select(columns?: string, options?: { count?: string }) {
    this.columns = columns ?? '';
    this.countRequested = options?.count === 'exact';
    this.operation = 'select';
    return this;
  }
  eq(column: string, value: unknown) { this.filters.push({ op: 'eq', column, value }); return this; }
  in(column: string, value: unknown) { this.filters.push({ op: 'in', column, value }); return this; }
  not(column: string, _operator: string, value: unknown) {
    this.filters.push({ op: 'not', column, value });
    return this;
  }
  is(column: string, value: unknown) { this.filters.push({ op: 'is', column, value }); return this; }
  order() { return this; }
  range() { return this; }
  limit() { return this; }
  single() { return Promise.resolve(this.response()); }
  maybeSingle() { return Promise.resolve(this.response()); }
  returns<T>() { return Promise.resolve(this.response() as unknown as T); }
  upsert(payload: unknown) {
    this.operation = 'upsert';
    this.db.recordUpsert(this.table, payload);
    return this;
  }
  insert(payload: unknown) { return this.upsert(payload); }
  delete() { this.operation = 'delete'; return this; }
  update() { return this; }

  then<TResult = FakeResponse>(
    onfulfilled?: ((value: FakeResponse) => TResult | PromiseLike<TResult>) | null,
  ): Promise<TResult> {
    return Promise.resolve(this.response()).then(onfulfilled);
  }

  private response(): FakeResponse {
    if (this.operation !== 'select') return { data: null, error: null };
    if (this.table === 'questions') {
      if (this.columns === 'question_kind, expected_answer, answer_hint') {
        return { data: [{ question_kind: 'mcq' }], error: null };
      }
      let rows = this.db.questions;
      for (const filter of this.filters) {
        if (filter.op === 'eq') {
          rows = rows.filter((row) => row[filter.column] === filter.value);
        } else if (filter.op === 'in') {
          const values = Array.isArray(filter.value)
            ? filter.value
            : String(filter.value).replace(/^\(|\)$/g, '').split(',');
          rows = rows.filter((row) => values.includes(row[filter.column]));
        }
      }
      return { data: rows, error: null, count: this.countRequested ? rows.length : null };
    }
    if (this.table === 'quiz_assignments') {
      if (this.columns === 'question_kinds, difficulty_mode' || this.columns === 'question_types') {
        return { data: [{}], error: null };
      }
      if (this.columns === 'id') return { data: [], error: null };
      return {
        data: this.db.assignments,
        error: null,
        count: this.countRequested ? this.db.assignments.length : null,
      };
    }
    return { data: [], error: null };
  }
}

class FakeSupabase {
  readonly queries: FakeQuery[] = [];
  readonly upserts: Array<{ table: string; payload: unknown }> = [];
  constructor(readonly questions: Row[] = [], readonly assignments: Row[] = []) {}
  from(table: string) {
    const query = new FakeQuery(table, this);
    this.queries.push(query);
    return query;
  }
  recordUpsert(table: string, payload: unknown) { this.upserts.push({ table, payload }); }
}

const baseQuestion = {
  subject_id: 'subject-1', chapter_id: 'chapter-1', topic_id: 'topic-1',
  concept: '', options: ['a', 'b', 'c', 'd'], correct_option: 0, position: 1,
  question_kind: 'mcq', expected_answer: null, answer_hint: null,
};
const fakeDb = new FakeSupabase(
  [
    { ...baseQuestion, id: 'q1', prompt: 'Concept question?', difficulty: 'easy', type: 'conceptual' },
    { ...baseQuestion, id: 'q2', prompt: 'Scenario question?', difficulty: 'easy', type: 'scenario' },
    { ...baseQuestion, id: 'q3', prompt: 'Applied question?', difficulty: 'moderate', type: 'application' },
    { ...baseQuestion, id: 'q4', prompt: 'Direct question?', difficulty: 'easy', type: 'direct' },
  ],
  [{
    id: 'assignment-1', title: 'Styles quiz', description: '', class_id: 'class-1',
    midterm_id: null, student_id: null, subject_id: 'subject-1', chapter_id: null,
    question_count: 10, due_at: null, is_active: true, created_at: '', updated_at: '',
    created_by: 'actor-1', quiz_assignment_topics: [], question_kinds: ['mcq'],
    difficulty_mode: 'mixed', question_types: ['scenario', 'direct'],
  }],
);

mock.module('../lib/supabase', () => ({
  getSupabaseAdmin: () => fakeDb,
  getSupabaseAnon: () => fakeDb,
  isSupabaseConfigured: () => true,
}));

const {
  ALL_QUESTION_TYPES,
  CatalogRepository,
  normalizeQuestionTypes,
  questionTypeFilterValues,
} = await import('../modules/catalog/infrastructure/catalog.repository');
const { AssignmentRepository } = await import('../modules/catalog/infrastructure/assignment.repository');
const { CatalogAppService } = await import('../modules/catalog/application/catalog.app.service');
const { CatalogController } = await import('../modules/catalog/presentation/catalog.controller');

function listService(role: string) {
  const captured: { scope?: Record<string, unknown>; options?: Record<string, unknown> } = {};
  const repository = {
    listQuestions: async () => [{
      id: 'q1', subjectId: 'subject-1', chapterId: 'chapter-1', topicId: 'topic-1',
      prompt: 'Prompt?', concept: '', difficulty: 'easy', type: 'direct',
      questionKind: 'mcq', options: [], correctOption: 2, expectedAnswer: 'secret',
      answerHint: 'hint', position: 1,
    }],
  };
  const real = new CatalogAppService(
    repository as never,
    {} as never,
    {} as never,
    { list: async () => ({}) } as never,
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
    const body = await response.json() as { data: Array<Record<string, unknown>> };
    expect(body.data[0]!.type).toBe('direct');
    expect(body.data[0]!.prompt).toBe('Prompt?');
    for (const key of ['correctOption', 'expectedAnswer', 'answerHint']) {
      expect(body.data[0]).not.toHaveProperty(key);
    }
  });

  test('admins keep grading fields and the question style', async () => {
    const { app, captured } = listService('admin');
    const response = await app.request('http://localhost/questions?types=direct');
    expect(captured.scope?.types).toEqual(['direct']);
    expect(captured.options?.includeAnswers).toBe(true);
    const body = await response.json() as { data: Array<Record<string, unknown>> };
    expect(body.data[0]!.type).toBe('direct');
    expect(body.data[0]!.correctOption).toBe(2);
    expect(body.data[0]!.expectedAnswer).toBe('secret');
  });

  test('the normalizers include five styles and map diect to direct', () => {
    expect(ALL_QUESTION_TYPES).toEqual([
      'conceptual', 'scenario', 'application', 'analytical', 'direct',
    ]);
    expect(normalizeQuestionTypes('diect,direct')).toEqual(['direct']);
    expect(questionTypeFilterValues('diect')).toEqual(expect.arrayContaining(['direct', 'diect']));
  });

  test('the repository filters styles in SQL and reports the filtered total', async () => {
    const result = await new CatalogRepository().listQuestions({
      types: ['scenario'], includeTotal: true, limit: 10,
    }) as { items: Array<{ type: string }>; total: number };
    expect(result.items.map((item) => item.type)).toEqual(['scenario']);
    expect(result.total).toBe(1);
    const typeFilter = fakeDb.queries.find(
      (query) => query.table === 'questions' && query.filters.some((filter) => filter.column === 'type'),
    );
    expect(typeFilter?.filters.find((filter) => filter.column === 'type')?.value).toContain('scenario');
  });

  test('direct filtering works by canonical name and legacy alias', async () => {
    for (const input of ['direct', 'diect']) {
      const result = await new CatalogRepository().listQuestions({
        types: input, includeTotal: true, limit: 10,
      }) as { items: Array<{ type: string }>; total: number };
      expect(result.items.map((item) => item.type)).toEqual(['direct']);
      expect(result.total).toBe(1);
    }
    const lastFilter = fakeDb.queries
      .filter((query) => query.table === 'questions')
      .at(-1)!
      .filters.find((filter) => filter.column === 'type')!;
    expect(lastFilter.value).toEqual(expect.arrayContaining(['direct', 'diect']));
  });

  test('assignments map types to snake_case and back without narrowing', async () => {
    const repository = new AssignmentRepository();
    const listed = await repository.list();
    const stored = listed[0] as unknown as { id: string; types?: string[]; topicIds: string[] };
    expect(stored.types).toEqual(['scenario', 'direct']);
    const allStyles = ['conceptual', 'scenario', 'application', 'analytical', 'direct'];
    await repository.save([{ ...stored, types: [] } as never]);
    const emptyUpsert = fakeDb.upserts.filter((entry) => entry.table === 'quiz_assignments').at(-1)!;
    expect((emptyUpsert.payload as Array<Record<string, unknown>>)[0]!.question_types).toEqual(allStyles);
    await repository.save([{ ...stored, types: ['diect'] } as never]);
    const upsert = fakeDb.upserts.filter((entry) => entry.table === 'quiz_assignments').at(-1)!;
    const payload = (upsert.payload as Array<Record<string, unknown>>)[0]!;
    expect(payload.question_types).toEqual(['direct']);
    expect(payload.question_kinds).toEqual(['mcq']);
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
    };
    const midterms = { list: async () => [], findById: async () => null };
    const service = new CatalogAppService(
      catalog as never, {} as never, assignments as never, {} as never, midterms as never,
    );
    const created = await service.createAssignment('actor-1', {
      title: 'Style quiz', classId: 'class-1', subjectId: 'subject-1',
      questionCount: 5, types: ['diect', 'scenario'],
    } as never) as unknown as { id: string; types?: string[] };
    expect(created.types).toEqual(['direct', 'scenario']);
    expect(stored[0]!.types).toEqual(['direct', 'scenario']);

    const renamed = await service.updateAssignment(created.id, { title: 'Renamed' } as never);
    expect((renamed as { types?: string[] }).types).toEqual(['direct', 'scenario']);
    const allStyles = ['conceptual', 'scenario', 'application', 'analytical', 'direct'];
    const cleared = await service.updateAssignment(created.id, { types: [] } as never);
    expect((cleared as { types?: string[] }).types).toEqual(allStyles);
    const nulled = await service.updateAssignment(created.id, { types: null } as never);
    expect((nulled as { types?: string[] }).types).toEqual(allStyles);
    const createdWithoutTypes = await service.createAssignment('actor-1', {
      title: 'All styles quiz', classId: 'class-1', subjectId: 'subject-1', questionCount: 5,
    } as never);
    expect((createdWithoutTypes as { types?: string[] }).types).toEqual(allStyles);
    expect(stored[1]!.types).toEqual(allStyles);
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
