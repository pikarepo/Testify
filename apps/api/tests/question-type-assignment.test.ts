import { describe, expect, test } from 'bun:test';
import type { ProfileSnapshot, QuestionSnapshot } from 'app-domain';
import { PracticeQuerySchema, StartAttemptDTOSchema } from 'app-shared';
import { examPolicy } from '../lib/exam-policy';
import { AttemptAppService } from '../modules/attempt/application/attempt.app.service';
import type { CatalogAppService } from '../modules/catalog/application/catalog.app.service';
import { QuizAppService } from '../modules/quiz/application/quiz.app.service';

const profile: ProfileSnapshot = {
  id: 'student-1',
  email: 'student@example.com',
  fullName: 'Student One',
  role: 'student',
  createdAt: '2026-01-01T00:00:00.000Z',
  classId: '00000000-0000-4000-8000-000000000002',
};

const activeMidtermId = '00000000-0000-4000-8000-000000000004';
const otherMidtermId = '00000000-0000-4000-8000-000000000009';

function question(index: number, type: QuestionSnapshot['type']): QuestionSnapshot {
  return {
    id: `q-${index}`,
    categoryId: 'topic-1',
    subjectId: '00000000-0000-4000-8000-000000000001',
    chapterId: 'chapter-1',
    topicId: 'topic-1',
    concept: `Concept ${index}`,
    difficulty: 'moderate',
    type,
    questionKind: 'mcq',
    prompt: `Question ${index}?`,
    options: ['One', 'Two', 'Three', 'Four'],
    correctOption: 2,
    expectedAnswer: 'Secret answer',
  };
}

function catalogStub(rows: QuestionSnapshot[]) {
  const subject = {
    id: '00000000-0000-4000-8000-000000000001',
    slug: 'physics',
    name: 'Physics',
    description: '',
    isActive: true,
  };
  return {
    listSubjects: async () => [subject],
    resolveSubject: async () => subject,
    getSubjectTree: async () => ({
      subject,
      chapters: [
        {
          id: 'chapter-1',
          subjectId: '00000000-0000-4000-8000-000000000001',
          title: 'Chapter',
          description: '',
          position: 0,
          weightPercent: 100,
          topics: [
            {
              id: 'topic-1',
              chapterId: 'chapter-1',
              title: 'Topic',
              description: '',
              position: 0,
              weightPercent: 100,
            },
          ],
          contents: [],
        },
      ],
    }),
    listQuestions: async () => rows,
    listMidterms: async () => [
      {
        id: activeMidtermId,
        semesterId: '00000000-0000-4000-8000-000000000005',
        code: 'mid-1',
        name: 'Mid 1',
        position: 1,
        isActive: true,
        subjectIds: ['00000000-0000-4000-8000-000000000001'],
        chapterIds: ['chapter-1'],
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      {
        id: otherMidtermId,
        semesterId: '00000000-0000-4000-8000-000000000005',
        code: 'mid-2',
        name: 'Mid 2',
        position: 2,
        isActive: false,
        subjectIds: [],
        chapterIds: [],
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ],
  } as unknown as CatalogAppService;
}

describe('quiz practice type filtering', () => {
  test('honors comma-separated styles and their legacy spellings', async () => {
    const rows = [
      question(1, 'conceptual'),
      question(2, 'scenario'),
      question(3, 'scenario'),
      question(4, 'application'),
      question(5, 'application'),
      question(6, 'analytical'),
    ];
    const service = new QuizAppService({} as never, catalogStub(rows));
    const result = await service.getPractice(
      PracticeQuerySchema.parse({
        count: 4,
        subjectId: '00000000-0000-4000-8000-000000000001',
        types: 'case_study,applied',
      }),
      profile,
    );
    expect(result.questions).toHaveLength(4);
    expect(result.questions.every((item) => ['scenario', 'application'].includes(item.type))).toBe(
      true,
    );
  });

  test('honors the singular style alias', async () => {
    const rows = [question(1, 'analytical'), question(2, 'analytical'), question(3, 'scenario')];
    const service = new QuizAppService({} as never, catalogStub(rows));
    const result = await service.getPractice(
      PracticeQuerySchema.parse({
        count: 2,
        subjectId: '00000000-0000-4000-8000-000000000001',
        type: 'analytical',
      }),
      profile,
    );
    expect(result.questions).toHaveLength(2);
    expect(result.questions.every((item) => item.type === 'analytical')).toBe(true);
  });

  test('exposes style counts in blueprint filters', async () => {
    const rows = [question(1, 'scenario'), question(2, 'scenario'), question(3, 'application')];
    const service = new QuizAppService({} as never, catalogStub(rows));
    const blueprint = await service.getBlueprint(profile, {
      subjectId: '00000000-0000-4000-8000-000000000001',
    });
    expect(blueprint.filters?.questionTypes).toEqual([
      { type: 'scenario', label: 'Scenario', count: 2 },
      { type: 'application', label: 'Application', count: 1 },
    ]);
  });

  test('keeps sibling filter counts visible when a style or difficulty filter is active', async () => {
    const rows = [
      { ...question(1, 'scenario'), difficulty: 'easy' as const },
      { ...question(2, 'scenario'), difficulty: 'moderate' as const },
      { ...question(3, 'application'), difficulty: 'moderate' as const },
    ];
    const service = new QuizAppService({} as never, catalogStub(rows));
    const blueprint = await service.getBlueprint(profile, {
      subjectId: '00000000-0000-4000-8000-000000000001',
      types: 'scenario',
      difficultyMode: 'easy',
    });
    expect(blueprint.filters?.difficulties).toEqual([
      { level: 'easy', count: 1 },
      { level: 'moderate', count: 1 },
    ]);

    const styleOnly = await service.getBlueprint(profile, {
      subjectId: '00000000-0000-4000-8000-000000000001',
      types: 'scenario',
    });
    expect(styleOnly.filters?.questionTypes).toEqual([
      { type: 'scenario', label: 'Scenario', count: 2 },
      { type: 'application', label: 'Application', count: 1 },
    ]);
  });

  test('ignores a caller-supplied midterm for students', async () => {
    const rows = [question(1, 'analytical'), question(2, 'analytical')];
    const service = new QuizAppService({} as never, catalogStub(rows));
    const result = await service.getPractice(
      PracticeQuerySchema.parse({
        count: 2,
        subjectId: '00000000-0000-4000-8000-000000000001',
        midtermId: otherMidtermId,
      }),
      profile,
    );
    expect(result.questions).toHaveLength(2);
  });
});

describe('assignment-resolved graded attempts', () => {
  interface Harness {
    service: AttemptAppService;
    lastPracticeQuery: () => Record<string, unknown>;
    storedQuestions: () => QuestionSnapshot[];
  }

  function harness(assignment: Record<string, unknown> | null): Harness {
    let lastQuery: Record<string, unknown> = {};
    let stored: QuestionSnapshot[] = [];
    const quiz = {
      resolveCurrentMidtermId: async () => activeMidtermId,
      getPractice: async (query: Record<string, unknown>) => {
        lastQuery = query;
        const type =
          typeof query.types === 'string'
            ? (query.types.split(',')[0] as QuestionSnapshot['type'])
            : 'conceptual';
        return { count: 2, questions: [question(1, type), question(2, type)] };
      },
    } as never;
    const catalog = {
      getAssignable: async () => ({ questionCount: 2, ...assignment }),
      // Password protection is covered by the catalog service; these attempts
      // use an assignment with no password, so the gate is a no-op here.
      verifyAssignmentPassword: async () => {},
    } as unknown as CatalogAppService;
    const attempts = {
      findActiveByStudent: async () => null,
      countSubmitted: async () => 0,
      create: async (snapshot: { questions: QuestionSnapshot[] }) => {
        stored = snapshot.questions;
      },
    } as never;
    return {
      service: new AttemptAppService({} as never, attempts, examPolicy, quiz, catalog),
      lastPracticeQuery: () => lastQuery,
      storedQuestions: () => stored,
    };
  }

  const assignmentBase = {
    subjectId: '00000000-0000-4000-8000-000000000001',
    chapterId: null,
    topicIds: ['topic-1'],
    midtermId: null,
    questionKinds: ['mcq'],
    difficultyMode: 'mixed',
  };

  test('passes camelCase assignment styles to the practice selector', async () => {
    const h = harness({ ...assignmentBase, types: ['case_study'] });
    const dto = StartAttemptDTOSchema.parse({
      questionCount: 2,
      assignmentId: '00000000-0000-4000-8000-000000000003',
    });
    const started = await h.service.start('student-1', dto, profile);
    expect(h.lastPracticeQuery().types).toBe('scenario');
    expect(started.questions.every((item) => item.type === 'scenario')).toBe(true);
    expect(h.storedQuestions().every((item) => item.type === 'scenario')).toBe(true);
  });

  test('accepts snake_case assignment styles', async () => {
    const h = harness({ ...assignmentBase, question_types: ['applied'] });
    const dto = StartAttemptDTOSchema.parse({
      questionCount: 2,
      assignmentId: '00000000-0000-4000-8000-000000000003',
    });
    await h.service.start('student-1', dto, profile);
    expect(h.lastPracticeQuery().types).toBe('application');
  });

  test('falls back to request styles when the assignment has none', async () => {
    const h = harness({ ...assignmentBase, types: [] });
    const dto = StartAttemptDTOSchema.parse({
      questionCount: 2,
      assignmentId: '00000000-0000-4000-8000-000000000003',
      types: ['analytical'],
    });
    await h.service.start('student-1', dto, profile);
    expect(h.lastPracticeQuery().types).toBe('analytical');
  });

  test('null or absent styles mean all styles', async () => {
    const h = harness({ ...assignmentBase, types: null });
    const dto = StartAttemptDTOSchema.parse({
      questionCount: 2,
      assignmentId: '00000000-0000-4000-8000-000000000003',
    });
    await h.service.start('student-1', dto, profile);
    expect(h.lastPracticeQuery().types).toBeUndefined();
  });

  test('live attempt payloads never include grading keys', async () => {
    const h = harness({ ...assignmentBase, types: ['scenario'] });
    const dto = StartAttemptDTOSchema.parse({
      questionCount: 2,
      assignmentId: '00000000-0000-4000-8000-000000000003',
    });
    const started = await h.service.start('student-1', dto, profile);
    for (const item of started.questions) {
      expect('correctOption' in item).toBe(false);
      expect('expectedAnswer' in item).toBe(false);
    }
  });

  test('self-started attempts use the derived midterm, not the request', async () => {
    const h = harness(null);
    const dto = StartAttemptDTOSchema.parse({ questionCount: 2, midtermId: otherMidtermId });
    await h.service.start('student-1', dto, profile);
    expect(h.lastPracticeQuery().midtermId).toBe(activeMidtermId);
  });

  test('assignment midterm stays authoritative over a caller-supplied one', async () => {
    const h = harness({ ...assignmentBase, midtermId: activeMidtermId, types: ['scenario'] });
    const dto = StartAttemptDTOSchema.parse({
      questionCount: 2,
      assignmentId: '00000000-0000-4000-8000-000000000003',
      midtermId: otherMidtermId,
    });
    await h.service.start('student-1', dto, profile);
    expect(h.lastPracticeQuery().midtermId).toBe(activeMidtermId);
  });

  test('students without an assigned class get the administrator message', async () => {
    const h = harness(null);
    const dto = StartAttemptDTOSchema.parse({ questionCount: 2 });
    await expect(
      h.service.start('student-1', dto, { ...profile, classId: undefined }),
    ).rejects.toThrow('Ask an administrator to assign your class.');
  });
});
