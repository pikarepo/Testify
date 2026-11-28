import { describe, expect, test } from 'bun:test';
import { Attempt } from '../modules/attempt/attempt.aggregate';
import type { AttemptQuestionSnapshot } from '../modules/attempt/attempt.types';
import { BadRequestError, ConflictError } from '../errors/app-error';

const questions: AttemptQuestionSnapshot[] = [
  {
    questionId: 'q001',
    categoryId: 'voltage',
    concept: 'voltage definition',
    difficulty: 'easy',
    prompt: 'What is voltage?',
    options: ['A', 'B', 'C', 'D'],
    correctOption: 0,
  },
  {
    questionId: 'q002',
    categoryId: 'voltage',
    concept: 'voltage definition',
    difficulty: 'moderate',
    prompt: 'How much work moves 2 C through 6 V?',
    options: ['3 J', '8 J', '12 J', '24 J'],
    correctOption: 2,
  },
  {
    questionId: 'q003',
    categoryId: 'current',
    concept: 'charge flow',
    difficulty: 'moderate',
    prompt: 'What is current?',
    options: ['A', 'B', 'C', 'D'],
    correctOption: 1,
  },
];

const started = () =>
  Attempt.start({
    id: 'attempt-1',
    studentId: 'student-1',
    questions,
    startedAt: new Date('2026-01-01T10:00:00.000Z'),
  });

describe('Attempt', () => {
  test('grades correct, wrong, and unanswered responses', () => {
    const attempt = started();
    const grade = attempt.submit(
      [
        { questionId: 'q001', selectedOption: 0, timeSpentSeconds: 10 },
        { questionId: 'q002', selectedOption: 1, timeSpentSeconds: 12 },
      ],
      new Date('2026-01-01T10:05:00.000Z'),
    );

    expect(grade.correctCount).toBe(1);
    expect(grade.wrongCount).toBe(1);
    expect(grade.unansweredCount).toBe(1);
    expect(grade.percentage).toBeCloseTo(33.33, 1);
    expect(grade.durationSeconds).toBe(300);
    expect(attempt.status).toBe('submitted');
  });

  test('groups concept accuracy for analytics', () => {
    const grade = started().submit(
      [
        { questionId: 'q001', selectedOption: 0, timeSpentSeconds: 5 },
        { questionId: 'q002', selectedOption: 2, timeSpentSeconds: 5 },
        { questionId: 'q003', selectedOption: 3, timeSpentSeconds: 5 },
      ],
      new Date('2026-01-01T10:01:00.000Z'),
    );

    const voltage = grade.concepts.find((concept) => concept.categoryId === 'voltage');
    const current = grade.concepts.find((concept) => concept.categoryId === 'current');
    expect(voltage?.correct).toBe(2);
    expect(voltage?.percentage).toBe(100);
    expect(current?.percentage).toBe(0);
  });

  test('rejects an answer for a question outside the attempt', () => {
    const attempt = started();
    expect(() =>
      attempt.submit(
        [{ questionId: 'q999', selectedOption: 0, timeSpentSeconds: 1 }],
        new Date('2026-01-01T10:01:00.000Z'),
      ),
    ).toThrow(BadRequestError);
  });

  test('rejects duplicate answers', () => {
    const attempt = started();
    expect(() =>
      attempt.submit(
        [
          { questionId: 'q001', selectedOption: 0, timeSpentSeconds: 1 },
          { questionId: 'q001', selectedOption: 1, timeSpentSeconds: 1 },
        ],
        new Date('2026-01-01T10:01:00.000Z'),
      ),
    ).toThrow(BadRequestError);
  });

  test('refuses a second submission', () => {
    const attempt = started();
    attempt.submit([], new Date('2026-01-01T10:01:00.000Z'));
    expect(() => attempt.submit([], new Date('2026-01-01T10:02:00.000Z'))).toThrow(ConflictError);
  });

  test('saves drafts for its own questions only', () => {
    const attempt = started();
    const saved = attempt.saveDraft([
      { questionId: 'q001', selectedOption: 2, timeSpentSeconds: 8 },
    ]);

    expect(saved).toHaveLength(1);
    expect(attempt.draftAnswers[0]?.selectedOption).toBe(2);
    expect(() =>
      attempt.saveDraft([{ questionId: 'q999', selectedOption: 0, timeSpentSeconds: 1 }]),
    ).toThrow(BadRequestError);
  });

  test('refuses to submit a voided attempt', () => {
    const attempt = Attempt.restore({
      ...started().snapshot,
      voidedAt: new Date('2026-01-01T10:01:00.000Z'),
    });
    expect(() => attempt.submit([], new Date('2026-01-01T10:02:00.000Z'))).toThrow(
      ConflictError,
    );
  });
});
