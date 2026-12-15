import { afterAll, describe, expect, mock, test } from 'bun:test';

/** Deterministic pg boundary: no live database, no network, no Supabase. */
interface DbCall {
  text: string;
  params: unknown[];
}

const calls: DbCall[] = [];

const questionRows = [
  {
    id: 'q1',
    subject_id: 'subject-1',
    chapter_id: 'chapter-1',
    topic_id: 'topic-1',
    prompt: 'Concept question?',
    concept: '',
    difficulty: 'easy',
    type: 'conceptual',
    options: ['a', 'b', 'c', 'd'],
    correct_option: 0,
    position: 1,
    question_kind: 'mcq',
    expected_answer: null,
    answer_hint: null,
  },
  {
    id: 'q2',
    subject_id: 'subject-1',
    chapter_id: 'chapter-1',
    topic_id: 'topic-1',
    prompt: 'Scenario question?',
    concept: '',
    difficulty: 'easy',
    type: 'scenario',
    options: ['a', 'b', 'c', 'd'],
    correct_option: 0,
    position: 2,
    question_kind: 'mcq',
    expected_answer: null,
    answer_hint: null,
  },
  {
    id: 'q3',
    subject_id: 'subject-1',
    chapter_id: 'chapter-1',
    topic_id: 'topic-1',
    prompt: 'Applied question?',
    concept: '',
    difficulty: 'moderate',
    type: 'application',
    options: ['a', 'b', 'c', 'd'],
    correct_option: 0,
    position: 3,
    question_kind: 'mcq',
    expected_answer: null,
    answer_hint: null,
  },
  {
    id: 'q4',
    subject_id: 'subject-1',
    chapter_id: 'chapter-1',
    topic_id: 'topic-1',
    prompt: 'Direct question?',
    concept: '',
    difficulty: 'easy',
    type: 'direct',
    options: ['a', 'b', 'c', 'd'],
    correct_option: 0,
    position: 4,
    question_kind: 'mcq',
    expected_answer: null,
    answer_hint: null,
  },
];

const assignmentRow = {
  id: 'assignment-1',
  title: 'Styles quiz',
  description: '',
  class_id: 'class-1',
  midterm_id: null,
  student_id: null,
  subject_id: 'subject-1',
  chapter_id: null,
  question_count: 10,
  due_at: null,
  is_active: true,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
  created_by: 'actor-1',
  topic_ids: [],
  question_kinds: ['mcq'],
  difficulty_mode: 'mixed',
  question_types: ['scenario', 'direct'],
};

function filterQuestions(text: string, params: unknown[]) {
  let rows = questionRows.map((row) => ({ ...row }));
  const typeMatch = text.match(/type = any\(\$(\d+)::text\[\]\)/);
  if (typeMatch) {
    const allowed = params[Number(typeMatch[1]) - 1] as string[];
    rows = rows.filter((row) => allowed.includes(row.type));
  }
  const kindMatch = text.match(/question_kind = any\(\$(\d+)::text\[\]\)/);
  if (kindMatch) {
    const allowed = params[Number(kindMatch[1]) - 1] as string[];
    rows = rows.filter((row) => allowed.includes(row.question_kind));
  }
  return rows.map((row) => ({ ...row, __total: rows.length }));
}

async function fakeQuery(text: string, params: unknown[] = []) {
  calls.push({ text, params });
  if (text.includes('from public.questions')) return filterQuestions(text, params);
  if (text.includes('from public.quiz_assignments a')) return [assignmentRow];
  return [];
}

const client = {
  query: async (text: string, params: unknown[] = []) => {
    calls.push({ text, params });
    return { rows: [], rowCount: 1 };
  },
};

mock.module('../lib/db', () => ({
  query: fakeQuery,
  queryOne: async (text: string, params: unknown[] = []) =>
    (await fakeQuery(text, params))[0] ?? null,
  execute: async (text: string, params: unknown[] = []) => {
    calls.push({ text, params });
    return 1;
  },
  transaction: async (work: (value: typeof client) => Promise<unknown>) => work(client),
  // The partial mock must cover every export other test files import from
  // `lib/db`; bun keeps module mocks for the rest of the run.
  requireRow: <T>(row: T | null | undefined, fallback: string): T => {
    if (row === null || row === undefined) throw new Error(fallback);
    return row;
  },
}));

const { CatalogRepository } = await import(
  '../modules/catalog/infrastructure/repositories/catalog.repository'
);
const { AssignmentRepository } = await import(
  '../modules/catalog/infrastructure/assignment.repository'
);

afterAll(() => mock.restore());

function typeFilterParam(call: DbCall): string[] {
  const match = call.text.match(/type = any\(\$(\d+)::text\[\]\)/);
  expect(match).not.toBeNull();
  return call.params[Number(match?.[1]) - 1] as string[];
}

describe('catalog repositories (pg boundary)', () => {
  test('listQuestions filters styles in SQL and reports the filtered total', async () => {
    const result = (await new CatalogRepository().listQuestions({
      types: ['scenario'],
      includeTotal: true,
      limit: 10,
    })) as { items: Array<{ type: string }>; total: number };

    expect(result.items.map((item) => item.type)).toEqual(['scenario']);
    expect(result.total).toBe(1);

    const call = calls.find(
      (entry) => entry.text.includes('from public.questions') && entry.text.includes('type = any('),
    );
    expect(call).toBeDefined();
    expect(typeFilterParam(call!)).toContain('scenario');
  });

  test('direct filtering works by canonical name and legacy alias', async () => {
    for (const input of ['direct', 'diect']) {
      const result = (await new CatalogRepository().listQuestions({
        types: input,
        includeTotal: true,
        limit: 10,
      })) as { items: Array<{ type: string }>; total: number };

      expect(result.items.map((item) => item.type)).toEqual(['direct']);
      expect(result.total).toBe(1);
    }

    const questionCalls = calls.filter(
      (entry) => entry.text.includes('from public.questions') && entry.text.includes('type = any('),
    );
    const lastFilter = typeFilterParam(questionCalls.at(-1)!);
    expect(lastFilter).toEqual(expect.arrayContaining(['direct', 'diect']));
  });

  test('assignments map types to snake_case and back without narrowing', async () => {
    const repository = new AssignmentRepository();
    const listed = await repository.list();
    const stored = listed[0] as unknown as {
      id: string;
      types?: string[];
      topicIds: string[];
    };
    expect(stored.types).toEqual(['scenario', 'direct']);

    const allStyles = ['conceptual', 'scenario', 'application', 'analytical', 'direct'];
    await repository.save([{ ...stored, types: [] } as never]);
    const emptyUpsert = calls
      .filter((entry) => entry.text.includes('insert into public.quiz_assignments'))
      .at(-1)!;
    const emptyPayload = JSON.parse(emptyUpsert.params[0] as string) as Array<
      Record<string, unknown>
    >;
    expect(emptyPayload[0]?.question_types).toEqual(allStyles);

    await repository.save([{ ...stored, types: ['diect'] } as never]);
    const upsert = calls
      .filter((entry) => entry.text.includes('insert into public.quiz_assignments'))
      .at(-1)!;
    const payload = (JSON.parse(upsert.params[0] as string) as Array<Record<string, unknown>>)[0]!;
    expect(payload.question_types).toEqual(['direct']);
    expect(payload.question_kinds).toEqual(['mcq']);
  });
});
