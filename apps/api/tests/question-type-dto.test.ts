import { describe, expect, test } from 'bun:test';
import {
  PracticeQuerySchema,
  QuestionListQuerySchema,
  QuizAssignmentCreateDTOSchema,
  QuizAssignmentUpdateDTOSchema,
  StartAttemptDTOSchema,
} from 'app-shared';

const subjectId = '00000000-0000-4000-8000-000000000001';
const classId = '00000000-0000-4000-8000-000000000002';

function assignmentInput(extra: Record<string, unknown> = {}) {
  return {
    title: 'Type-filtered quiz',
    description: '',
    classId,
    midtermId: null,
    studentId: null,
    subjectId,
    chapterId: null,
    topicIds: [],
    questionCount: 10,
    dueAt: null,
    isActive: true,
    ...extra,
  };
}

describe('StartAttemptDTOSchema question styles', () => {
  test('accepts a unique list of up to five canonical styles', () => {
    const parsed = StartAttemptDTOSchema.parse({
      questionCount: 10,
      types: ['conceptual', 'scenario', 'application', 'analytical', 'direct'],
    });
    expect(parsed.types).toEqual([
      'conceptual',
      'scenario',
      'application',
      'analytical',
      'direct',
    ]);
  });

  test('accepts the direct style and rejects a sixth style', () => {
    expect(StartAttemptDTOSchema.parse({ types: ['direct'] }).types).toEqual(['direct']);
    expect(() =>
      StartAttemptDTOSchema.parse({
        types: ['conceptual', 'scenario', 'application', 'analytical', 'direct', 'conceptual'],
      }),
    ).toThrow();
  });

  test('rejects unknown or duplicate style lists', () => {
    expect(() => StartAttemptDTOSchema.parse({ types: ['case_study'] })).toThrow();
    expect(() => StartAttemptDTOSchema.parse({ types: ['scenario', 'scenario'] })).toThrow();
    expect(() => StartAttemptDTOSchema.parse({ types: ['mcq'] })).toThrow();
  });

  test('absent styles are left undefined', () => {
    const parsed = StartAttemptDTOSchema.parse({});
    expect(parsed.types).toBeUndefined();
    expect('types' in parsed).toBe(false);
  });
});

describe('quiz assignment DTO question styles', () => {
  test('create accepts a unique style list, including direct', () => {
    const parsed = QuizAssignmentCreateDTOSchema.parse(
      assignmentInput({ types: ['scenario', 'direct'] }),
    );
    expect(parsed.types).toEqual(['scenario', 'direct']);
    expect(() =>
      QuizAssignmentCreateDTOSchema.parse(
        assignmentInput({
          types: ['conceptual', 'scenario', 'application', 'analytical', 'direct', 'direct'],
        }),
      ),
    ).toThrow();
  });

  test('create rejects invalid style values', () => {
    expect(() => QuizAssignmentCreateDTOSchema.parse(assignmentInput({ types: ['essay'] }))).toThrow();
    expect(() =>
      QuizAssignmentCreateDTOSchema.parse(assignmentInput({ types: ['mcq', 'mcq'] })),
    ).toThrow();
  });

  test('partial update accepts styles without injecting a default difficulty mode', () => {
    const parsed = QuizAssignmentUpdateDTOSchema.parse({ types: ['application'] });
    expect(parsed.types).toEqual(['application']);
    expect(parsed.difficultyMode).toBeUndefined();
    expect('difficultyMode' in parsed).toBe(false);
    expect(() => QuizAssignmentUpdateDTOSchema.parse({ types: [] })).not.toThrow();
    expect(() => QuizAssignmentUpdateDTOSchema.parse({ types: ['nope'] })).toThrow();
  });
});

describe('PracticeQuerySchema question styles', () => {
  test('accepts comma-separated styles and the singular alias', () => {
    const parsed = PracticeQuerySchema.parse({ types: 'analytical,scenario', type: 'application' });
    expect(parsed.types).toBe('analytical,scenario');
    expect(parsed.type).toBe('application');
  });

  test('rejects an invalid singular style', () => {
    expect(() => PracticeQuerySchema.parse({ type: 'case_study' })).toThrow();
  });

  test('styles are optional', () => {
    const parsed = PracticeQuerySchema.parse({});
    expect(parsed.types).toBeUndefined();
    expect(parsed.type).toBeUndefined();
  });
});

describe('QuestionListQuerySchema catalog filters', () => {
  test('accepts comma-separated styles, answer formats and a difficulty mode', () => {
    const parsed = QuestionListQuerySchema.parse({
      types: 'scenario,analytical',
      questionKinds: 'mcq,short_answer',
      difficultyMode: 'difficult',
    });
    expect(parsed.types).toBe('scenario,analytical');
    expect(parsed.questionKinds).toBe('mcq,short_answer');
    expect(parsed.difficultyMode).toBe('difficult');
  });

  test('rejects invalid modes and over-long filters', () => {
    expect(() => QuestionListQuerySchema.parse({ difficultyMode: 'random' })).toThrow();
    expect(() => QuestionListQuerySchema.parse({ types: 'a'.repeat(81) })).toThrow();
  });
});
