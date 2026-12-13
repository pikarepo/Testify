import { describe, expect, test } from 'bun:test';
import {
  practiceQueryDto,
  questionListQueryDto,
  quizAssignmentCreateDto,
  quizAssignmentUpdateDto,
  startAttemptDto,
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

describe('startAttemptDto question styles', () => {
  test('accepts a unique list of up to five canonical styles', () => {
    const parsed = startAttemptDto.parse({
      questionCount: 10,
      types: ['conceptual', 'scenario', 'application', 'analytical', 'direct'],
    });
    expect(parsed.types).toEqual(['conceptual', 'scenario', 'application', 'analytical', 'direct']);
  });

  test('accepts the direct style and rejects a sixth style', () => {
    expect(startAttemptDto.parse({ types: ['direct'] }).types).toEqual(['direct']);
    expect(() =>
      startAttemptDto.parse({
        types: ['conceptual', 'scenario', 'application', 'analytical', 'direct', 'conceptual'],
      }),
    ).toThrow();
  });

  test('rejects unknown or duplicate style lists', () => {
    expect(() => startAttemptDto.parse({ types: ['case_study'] })).toThrow();
    expect(() => startAttemptDto.parse({ types: ['scenario', 'scenario'] })).toThrow();
    expect(() => startAttemptDto.parse({ types: ['mcq'] })).toThrow();
  });

  test('absent styles are left undefined', () => {
    const parsed = startAttemptDto.parse({});
    expect(parsed.types).toBeUndefined();
    expect('types' in parsed).toBe(false);
  });
});

describe('quiz assignment DTO question styles', () => {
  test('create accepts a unique style list, including direct', () => {
    const parsed = quizAssignmentCreateDto.parse(
      assignmentInput({ types: ['scenario', 'direct'] }),
    );
    expect(parsed.types).toEqual(['scenario', 'direct']);
    expect(() =>
      quizAssignmentCreateDto.parse(
        assignmentInput({
          types: ['conceptual', 'scenario', 'application', 'analytical', 'direct', 'direct'],
        }),
      ),
    ).toThrow();
  });

  test('create rejects invalid style values', () => {
    expect(() => quizAssignmentCreateDto.parse(assignmentInput({ types: ['essay'] }))).toThrow();
    expect(() =>
      quizAssignmentCreateDto.parse(assignmentInput({ types: ['mcq', 'mcq'] })),
    ).toThrow();
  });

  test('partial update accepts styles without injecting a default difficulty mode', () => {
    const parsed = quizAssignmentUpdateDto.parse({ types: ['application'] });
    expect(parsed.types).toEqual(['application']);
    expect(parsed.difficultyMode).toBeUndefined();
    expect('difficultyMode' in parsed).toBe(false);
    expect(() => quizAssignmentUpdateDto.parse({ types: [] })).not.toThrow();
    expect(() => quizAssignmentUpdateDto.parse({ types: ['nope'] })).toThrow();
  });
});

describe('practiceQueryDto question styles', () => {
  test('accepts comma-separated styles and the singular alias', () => {
    const parsed = practiceQueryDto.parse({ types: 'analytical,scenario', type: 'application' });
    expect(parsed.types).toBe('analytical,scenario');
    expect(parsed.type).toBe('application');
  });

  test('rejects an invalid singular style', () => {
    expect(() => practiceQueryDto.parse({ type: 'case_study' })).toThrow();
  });

  test('styles are optional', () => {
    const parsed = practiceQueryDto.parse({});
    expect(parsed.types).toBeUndefined();
    expect(parsed.type).toBeUndefined();
  });
});

describe('questionListQueryDto catalog filters', () => {
  test('accepts comma-separated styles, answer formats and a difficulty mode', () => {
    const parsed = questionListQueryDto.parse({
      types: 'scenario,analytical',
      questionKinds: 'mcq,short_answer',
      difficultyMode: 'difficult',
    });
    expect(parsed.types).toBe('scenario,analytical');
    expect(parsed.questionKinds).toBe('mcq,short_answer');
    expect(parsed.difficultyMode).toBe('difficult');
  });

  test('rejects invalid modes and over-long filters', () => {
    expect(() => questionListQueryDto.parse({ difficultyMode: 'random' })).toThrow();
    expect(() => questionListQueryDto.parse({ types: 'a'.repeat(81) })).toThrow();
  });
});
