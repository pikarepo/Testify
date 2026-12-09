import { describe, expect, test } from 'bun:test';
import type { AttemptState, ProfileSnapshot, QuestionSnapshot } from 'app-domain';
import {
  type CatalogQuestion,
  type Midterm,
  PracticeQuerySchema,
  StartAttemptDTOSchema,
  type Subject,
} from 'app-shared';
import { examPolicy } from '../lib/exam-policy';
import { AttemptAppService } from '../modules/attempt/application/attempt.app.service';
import type { CatalogAppService } from '../modules/catalog/application/catalog.app.service';
import { QuizAppService } from '../modules/quiz/application/quiz.app.service';

const SUBJECT_ID = '00000000-0000-4000-8000-000000000001';
const OUTSIDE_SUBJECT_ID = '00000000-0000-4000-8000-000000000002';
const CLASS_ID = '00000000-0000-4000-8000-000000000003';
const MIDTERM_ID = '00000000-0000-4000-8000-000000000004';
const SEMESTER_ID = '00000000-0000-4000-8000-000000000005';
const CHAPTER_ID = '00000000-0000-4000-8000-000000000011';
const TOPIC_ID = '00000000-0000-4000-8000-000000000012';

const student: ProfileSnapshot = {
  id: '00000000-0000-4000-8000-000000000009',
  email: 'student@example.edu',
  fullName: 'Student One',
  role: 'student',
  createdAt: '2026-01-01T00:00:00.000Z',
  classId: CLASS_ID,
  semesterId: SEMESTER_ID,
};

function subject(id: string, name: string): Subject {
  return { id, slug: name.toLowerCase(), name, description: '', isActive: true };
}

function row(id: string, overrides: Partial<CatalogQuestion> = {}): CatalogQuestion {
  return {
    id,
    subjectId: SUBJECT_ID,
    chapterId: CHAPTER_ID,
    topicId: TOPIC_ID,
    prompt: `Question ${id}?`,
    concept: '',
    difficulty: 'moderate',
    type: 'conceptual',
    questionKind: 'mcq',
    options: ['A', 'B', 'C', 'D'],
    correctOption: 2,
    expectedAnswer: null,
    answerHint: null,
    position: 1,
    ...overrides,
  };
}

const rows = [
  row('00000000-0000-4000-8000-000000000021'),
  row('00000000-0000-4000-8000-000000000022', {
    questionKind: 'short_answer',
    correctOption: -1,
    expectedAnswer: 'REFERENCE_ANSWER',
    answerHint: 'REFERENCE_HINT',
    options: [],
  }),
];

/** Mirrors the real catalog: answers are stripped unless explicitly opted into. */
function harness(options: { classSubjects?: Subject[]; midterms?: Midterm[] } = {}) {
  const classSubjects = options.classSubjects ?? [subject(SUBJECT_ID, 'Physics')];
  const allSubjects = [subject(SUBJECT_ID, 'Physics'), subject(OUTSIDE_SUBJECT_ID, 'Chemistry')];
  const calls = {
    listQuestions: [] as Array<{ scope: unknown; options: unknown }>,
    listSubjects: [] as Array<string | undefined>,
  };
  const catalog = {
    listMidterms: async () => options.midterms ?? [],
    listSubjects: async (classId?: string) => {
      calls.listSubjects.push(classId);
      return classId ? classSubjects : allSubjects;
    },
    resolveSubject: async (_profile?: ProfileSnapshot, requestedId?: string) =>
      requestedId
        ? (allSubjects.find((item) => item.id === requestedId && item.isActive) ?? null)
        : (classSubjects.find((item) => item.isActive) ?? null),
    getSubjectTree: async (id: string) => ({
      subject: subject(id, id),
      chapters: [
        {
          id: CHAPTER_ID,
          subjectId: id,
          title: 'Chapter',
          description: '',
          position: 0,
          weightPercent: 100,
          topics: [
            {
              id: TOPIC_ID,
              chapterId: CHAPTER_ID,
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
    listQuestions: async (scope: unknown, opts: { includeAnswers?: boolean } = {}) => {
      calls.listQuestions.push({ scope, options: opts });
      return opts.includeAnswers
        ? rows
        : rows.map(
            ({ correctOption: _option, expectedAnswer: _answer, answerHint: _hint, ...safe }) =>
              safe as CatalogQuestion,
          );
    },
  } as unknown as CatalogAppService;
  return { catalog, calls, quiz: new QuizAppService({} as never, catalog) };
}

function activeMidterm(subjectIds: string[]): Midterm {
  return {
    id: MIDTERM_ID,
    semesterId: SEMESTER_ID,
    code: 'mid-1',
    name: 'Mid 1',
    position: 1,
    isActive: true,
    subjectIds,
    chapterIds: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

describe('internal answer availability', () => {
  test('practice snapshots carry real answer values from an internal catalog load', async () => {
    const { quiz, calls } = harness();
    const result = await quiz.getPractice(
      PracticeQuerySchema.parse({ count: 2, subjectId: SUBJECT_ID }),
      student,
    );

    expect(result.questions).toHaveLength(2);
    expect(calls.listQuestions).toHaveLength(1);
    expect(calls.listQuestions[0]?.options).toEqual({ includeAnswers: true });
    const byId = new Map(result.questions.map((question) => [question.id, question]));
    expect(byId.get(rows[0]!.id)?.correctOption).toBe(2);
    expect(byId.get(rows[1]!.id)?.correctOption).toBe(-1);
    expect(byId.get(rows[1]!.id)?.expectedAnswer).toBe('REFERENCE_ANSWER');
  });

  test('graded attempts keep answers in storage but strip them from live payloads', async () => {
    const { quiz } = harness();
    let stored: AttemptState | null = null;
    const attempts = {
      findActiveByStudent: async () => stored,
      countSubmitted: async () => 0,
      create: async (snapshot: AttemptState) => {
        stored = snapshot;
      },
      findById: async () => stored,
    } as never;
    const service = new AttemptAppService({} as never, attempts, examPolicy, quiz);
    const started = await service.start(
      student.id,
      StartAttemptDTOSchema.parse({ questionCount: 2, subjectId: SUBJECT_ID }),
      student,
    );

    expect(started.questions).toHaveLength(2);
    for (const question of stored!.questions) {
      expect(typeof question.correctOption).toBe('number');
    }
    expect(stored!.questions.find((q) => q.questionId === rows[1]!.id)?.expectedAnswer).toBe(
      'REFERENCE_ANSWER',
    );
    for (const live of [
      ...started.questions,
      ...(await service.getActive(student.id))!.questions,
    ]) {
      expect(Object.keys(live)).not.toContain('correctOption');
      expect(Object.keys(live)).not.toContain('expectedAnswer');
      expect(Object.keys(live)).not.toContain('answerHint');
    }
  });

  test('midterm scope never widens to subjects outside the student class', async () => {
    const { quiz, calls } = harness({
      classSubjects: [subject(OUTSIDE_SUBJECT_ID, 'Chemistry')],
      midterms: [activeMidterm([SUBJECT_ID])],
    });
    const result = await quiz.getPractice(PracticeQuerySchema.parse({ count: 1 }), student);

    expect(result.questions).toEqual([]);
    expect(calls.listSubjects).toEqual([CLASS_ID]);
    expect(calls.listQuestions).toEqual([]);
  });

  test('midterm scope still selects an in-scope class subject', async () => {
    const { quiz } = harness({ midterms: [activeMidterm([SUBJECT_ID])] });
    const result = await quiz.getPractice(PracticeQuerySchema.parse({ count: 1 }), student);

    expect(result.questions).toHaveLength(1);
    const source = rows.find((item) => item.id === result.questions[0]?.id);
    expect(source).toBeDefined();
    expect(result.questions[0]?.correctOption).toBe(source?.correctOption ?? 0);
  });
});
