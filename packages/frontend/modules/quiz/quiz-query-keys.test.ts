import { describe, expect, test } from 'bun:test';
import { practiceQueryKey, quizBlueprintQueryKey } from './quiz-query-keys';

function stable(value: unknown): string {
  return JSON.stringify(value);
}

describe('quiz filter cache keys', () => {
  test('blueprint key changes independently for answer formats and styles', () => {
    const base = quizBlueprintQueryKey('student-1', 'class-1', { subjectId: 'subject-1' });
    const mcq = quizBlueprintQueryKey('student-1', 'class-1', {
      subjectId: 'subject-1',
      questionKinds: ['mcq'],
    });
    const direct = quizBlueprintQueryKey('student-1', 'class-1', {
      subjectId: 'subject-1',
      types: ['direct'],
    });
    const composed = quizBlueprintQueryKey('student-1', 'class-1', {
      subjectId: 'subject-1',
      questionKinds: ['mcq'],
      types: ['direct'],
    });

    expect(stable(base)).not.toBe(stable(mcq));
    expect(stable(base)).not.toBe(stable(direct));
    expect(stable(mcq)).not.toBe(stable(direct));
    expect(stable(composed)).toContain('"mcq"');
    expect(stable(composed)).toContain('"direct"');
  });

  test('practice key changes independently for answer formats and styles', () => {
    const base = practiceQueryKey({ count: 10 });
    const written = practiceQueryKey({ count: 10, questionKinds: ['short_answer'] });
    const direct = practiceQueryKey({ count: 10, types: ['direct'] });
    const composed = practiceQueryKey({
      count: 10,
      questionKinds: ['short_answer'],
      types: ['direct'],
    });

    expect(stable(base)).not.toBe(stable(written));
    expect(stable(base)).not.toBe(stable(direct));
    expect(stable(written)).not.toBe(stable(direct));
    expect(stable(composed)).toContain('"short_answer"');
    expect(stable(composed)).toContain('"direct"');
  });
});
