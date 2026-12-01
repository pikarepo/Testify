import { describe, expect, test } from 'bun:test';
import { Attempt, type AttemptQuestionSnapshot, type ProfileSnapshot } from 'app-domain';
import { QuizScopeQuerySchema } from 'app-shared';
import type { CatalogAppService } from '../modules/catalog/application/catalog.app.service';
import { QuizAppService } from '../modules/quiz/application/quiz.app.service';

const subjectId = '00000000-0000-4000-8000-000000000001';
const chapterId = '00000000-0000-4000-8000-000000000011';
const topicId = '00000000-0000-4000-8000-000000000012';

const admin: ProfileSnapshot = {
  id: 'admin-1',
  email: 'admin@example.com',
  fullName: 'Admin One',
  role: 'admin',
  createdAt: '2026-01-01T00:00:00.000Z',
};

function bankRow(
  id: string,
  overrides: {
    type: 'conceptual' | 'scenario' | 'application' | 'analytical' | 'direct';
    questionKind: 'mcq' | 'short_answer' | 'long_answer';
    difficulty: 'easy' | 'moderate' | 'difficult';
    origin?: 'imported' | 'direct';
  },
) {
  return {
    id,
    subjectId,
    chapterId,
    topicId,
    concept: `${overrides.origin ?? 'direct'} concept`,
    difficulty: overrides.difficulty,
    type: overrides.type,
    questionKind: overrides.questionKind,
    prompt: `Question ${id}?`,
    options: ['A', 'B', 'C', 'D'],
    correctOption: 1,
    position: 0,
  };
}

/**
 * The topic metadata deliberately advertises a stale `questionCount`: the
 * blueprint must count actual bank rows, including directly-created MCQs.
 */
function catalogStub(rows: ReturnType<typeof bankRow>[]): CatalogAppService {
  const subject = {
    id: subjectId,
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
          id: chapterId,
          subjectId,
          title: 'Chapter',
          description: '',
          position: 0,
          weightPercent: 100,
          questionCount: 99,
          topics: [
            {
              id: topicId,
              chapterId,
              title: 'Topic',
              description: '',
              position: 0,
              weightPercent: 100,
              questionCount: 99,
            },
          ],
          contents: [],
        },
      ],
    }),
    listQuestions: async () => rows,
  } as unknown as CatalogAppService;
}

function blueprintService(rows: ReturnType<typeof bankRow>[]): QuizAppService {
  return new QuizAppService({} as never, catalogStub(rows));
}

describe('blueprint query contract', () => {
  test('keeps style, format and mode filters through Zod parsing', () => {
    const scope = QuizScopeQuerySchema.parse({
      subjectId,
      questionKinds: 'mcq,short_answer',
      types: 'case_study,applied',
      type: 'analytical',
      difficultyMode: 'easy',
    });
    expect(scope.questionKinds).toBe('mcq,short_answer');
    expect(scope.types).toBe('case_study,applied');
    expect(scope.type).toBe('analytical');
    expect(scope.difficultyMode).toBe('easy');
  });
});

describe('blueprint counts from actual bank rows', () => {
  const rows = [
    bankRow('imported-mcq', {
      type: 'conceptual',
      questionKind: 'mcq',
      difficulty: 'moderate',
      origin: 'imported',
    }),
    bankRow('direct-mcq', {
      type: 'scenario',
      questionKind: 'mcq',
      difficulty: 'easy',
      origin: 'direct',
    }),
    bankRow('direct-written', {
      type: 'scenario',
      questionKind: 'short_answer',
      difficulty: 'moderate',
      origin: 'direct',
    }),
  ];

  test('questionKinds=mcq counts both the imported and the direct MCQ', async () => {
    const blueprint = await blueprintService(rows).getBlueprint(
      admin,
      QuizScopeQuerySchema.parse({ subjectId, questionKinds: 'mcq' }),
    );
    expect(blueprint.totalQuestions).toBe(2);
    expect(blueprint.categories[0]?.questionCount).toBe(2);
    expect(blueprint.chapters[0]?.questionCount).toBe(2);
    expect(blueprint.filters?.questionKinds).toEqual([
      { kind: 'mcq', label: 'MCQs', count: 2 },
      { kind: 'short_answer', label: 'Short Q/A', count: 1 },
    ]);
    expect(blueprint.filters?.questionTypes).toEqual([
      { type: 'conceptual', label: 'Conceptual', count: 1 },
      { type: 'scenario', label: 'Scenario', count: 1 },
    ]);
  });

  test('types=scenario filters styles independently of answer format', async () => {
    const blueprint = await blueprintService(rows).getBlueprint(
      admin,
      QuizScopeQuerySchema.parse({ subjectId, types: 'scenario' }),
    );
    expect(blueprint.totalQuestions).toBe(2);
    expect(blueprint.filters?.questionTypes).toEqual([
      { type: 'conceptual', label: 'Conceptual', count: 1 },
      { type: 'scenario', label: 'Scenario', count: 2 },
    ]);
    expect(blueprint.filters?.questionKinds).toEqual([
      { kind: 'mcq', label: 'MCQs', count: 1 },
      { kind: 'short_answer', label: 'Short Q/A', count: 1 },
    ]);
  });

  test('format and style filters combine', async () => {
    const blueprint = await blueprintService(rows).getBlueprint(
      admin,
      QuizScopeQuerySchema.parse({ subjectId, questionKinds: 'mcq', types: 'scenario' }),
    );
    expect(blueprint.totalQuestions).toBe(1);
    expect(blueprint.categories[0]?.questionCount).toBe(1);
    expect(blueprint.filters?.questionKinds).toEqual([
      { kind: 'mcq', label: 'MCQs', count: 1 },
      { kind: 'short_answer', label: 'Short Q/A', count: 1 },
    ]);
  });

  test('unknown and empty filters do not narrow the pool', async () => {
    for (const query of [{ types: '' }, { types: 'not-a-style' }, { questionKinds: '' }]) {
      const blueprint = await blueprintService(rows).getBlueprint(
        admin,
        QuizScopeQuerySchema.parse({ subjectId, ...query }),
      );
      expect(blueprint.totalQuestions).toBe(3);
      expect(blueprint.categories[0]?.questionCount).toBe(3);
      expect(blueprint.filters?.questionTypes?.reduce((sum, item) => sum + item.count, 0)).toBe(3);
    }
  });

  test('types=direct and the diect alias select direct MCQs by style', async () => {
    const directRows = [
      bankRow('direct-mcq', {
        type: 'direct',
        questionKind: 'mcq',
        difficulty: 'moderate',
      }),
      bankRow('conceptual-mcq', {
        type: 'conceptual',
        questionKind: 'mcq',
        difficulty: 'moderate',
      }),
    ];
    for (const types of ['direct', 'diect']) {
      const blueprint = await blueprintService(directRows).getBlueprint(
        admin,
        QuizScopeQuerySchema.parse({ subjectId, types }),
      );
      expect(blueprint.totalQuestions).toBe(1);
      expect(blueprint.categories[0]?.questionCount).toBe(1);
      expect(blueprint.filters?.questionTypes).toEqual([
        { type: 'conceptual', label: 'Conceptual', count: 1 },
        { type: 'direct', label: 'Direct', count: 1 },
      ]);
    }
  });

  test('difficultyMode narrows the same filtered rows', async () => {
    const blueprint = await blueprintService(rows).getBlueprint(
      admin,
      QuizScopeQuerySchema.parse({ subjectId, difficultyMode: 'easy' }),
    );
    expect(blueprint.totalQuestions).toBe(1);
    expect(blueprint.filters?.difficulties).toEqual([
      { level: 'easy', count: 1 },
      { level: 'moderate', count: 2 },
    ]);
  });
});

describe('graded response style', () => {
  test('carries the question style through grading for review badges', () => {
    const question: AttemptQuestionSnapshot = {
      questionId: 'question-1',
      categoryId: topicId,
      concept: 'Scenario concept',
      difficulty: 'moderate',
      type: 'scenario',
      questionKind: 'mcq',
      prompt: 'Question?',
      options: ['A', 'B', 'C', 'D'],
      correctOption: 1,
    };
    const startedAt = new Date('2026-01-01T00:00:00.000Z');
    const attempt = Attempt.start({
      id: '00000000-0000-4000-8000-000000000099',
      studentId: '00000000-0000-4000-8000-000000000098',
      questions: [question],
      startedAt,
    });
    const grade = attempt.submit([], new Date('2026-01-01T00:00:05.000Z'));
    expect(grade.responses[0]?.type).toBe('scenario');
    expect(grade.responses[0]?.questionKind).toBe('mcq');
  });
});
