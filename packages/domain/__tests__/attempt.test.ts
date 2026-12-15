import { describe, expect, test } from 'bun:test';
import { BadRequestError, ConflictError, NotFoundError } from '../errors/app-error';
import type { AttemptQuestionSnapshot } from '../modules/attempt/attempt.aggregate';
import { Attempt, reviewResponse } from '../modules/attempt/attempt.aggregate';

const questions: AttemptQuestionSnapshot[] = [
  {
    questionId: 'q001',
    categoryId: 'voltage',
    concept: 'voltage definition',
    difficulty: 'easy',
    questionKind: 'mcq',
    prompt: 'What is voltage?',
    options: ['A', 'B', 'C', 'D'],
    correctOption: 0,
  },
  {
    questionId: 'q002',
    categoryId: 'voltage',
    concept: 'voltage definition',
    difficulty: 'moderate',
    questionKind: 'mcq',
    prompt: 'How much work moves 2 C through 6 V?',
    options: ['3 J', '8 J', '12 J', '24 J'],
    correctOption: 2,
  },
  {
    questionId: 'q003',
    categoryId: 'current',
    concept: 'charge flow',
    difficulty: 'moderate',
    questionKind: 'mcq',
    prompt: 'What is current?',
    options: ['A', 'B', 'C', 'D'],
    correctOption: 1,
  },
];

const writtenQuestions: AttemptQuestionSnapshot[] = [
  questions[0]!,
  {
    questionId: 'q004',
    categoryId: 'voltage',
    concept: 'units',
    difficulty: 'easy',
    questionKind: 'short_answer',
    expectedAnswer: 'Joule | energy',
    answerHint: 'Think of the SI unit for work.',
    prompt: 'Name the SI unit of work.',
    options: [],
    correctOption: -1,
  },
  {
    questionId: 'q005',
    categoryId: 'current',
    concept: 'charge flow',
    difficulty: 'difficult',
    questionKind: 'long_answer',
    expectedAnswer: 'Current is the rate of charge flow.',
    prompt: 'Explain current with an example.',
    options: [],
    correctOption: -1,
  },
];

const started = () =>
  Attempt.start({
    id: 'attempt-1',
    studentId: 'student-1',
    questions,
    startedAt: new Date('2026-01-01T10:00:00.000Z'),
  });

const startedWithWritten = () =>
  Attempt.start({
    id: 'attempt-2',
    studentId: 'student-1',
    questions: writtenQuestions,
    startedAt: new Date('2026-01-01T10:00:00.000Z'),
  });

const submittedGrade = () =>
  startedWithWritten().submit(
    [
      { questionId: 'q001', selectedOption: 0, timeSpentSeconds: 5 },
      { questionId: 'q004', selectedOption: null, timeSpentSeconds: 8, answerText: '  JOULE!! ' },
      { questionId: 'q005', selectedOption: null, timeSpentSeconds: 20, answerText: 'It flows.' },
    ],
    new Date('2026-01-01T10:05:00.000Z'),
  );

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
    expect(grade.pendingReviewCount).toBe(0);
    expect(grade.gradedCount).toBe(3);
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

  test('saves and clamps the question position with the draft', () => {
    const attempt = started();
    attempt.saveDraft(
      [{ questionId: 'q001', selectedOption: 1, timeSpentSeconds: 3 }],
      new Date('2026-01-01T10:01:00.000Z'),
      2,
    );
    expect(attempt.currentIndex).toBe(2);

    // A stale index past the last question is clamped, and omitting it keeps
    // the last saved position.
    attempt.saveDraft(
      [{ questionId: 'q001', selectedOption: 1, timeSpentSeconds: 3 }],
      new Date('2026-01-01T10:02:00.000Z'),
      99,
    );
    expect(attempt.currentIndex).toBe(2);
    attempt.saveDraft([{ questionId: 'q001', selectedOption: 0, timeSpentSeconds: 1 }]);
    expect(attempt.currentIndex).toBe(2);

    expect(() =>
      attempt.saveDraft(
        [{ questionId: 'q001', selectedOption: 0, timeSpentSeconds: 1 }],
        new Date('2026-01-01T10:03:00.000Z'),
        -1,
      ),
    ).toThrow(BadRequestError);
  });

  test('refuses to submit a voided attempt', () => {
    const attempt = Attempt.restore({
      ...started().snapshot,
      voidedAt: new Date('2026-01-01T10:01:00.000Z'),
    });
    expect(() => attempt.submit([], new Date('2026-01-01T10:02:00.000Z'))).toThrow(ConflictError);
  });

  test('defaults legacy snapshots without a question kind to MCQ', () => {
    const legacy = {
      ...questions[0]!,
      questionKind: undefined,
    } as unknown as AttemptQuestionSnapshot;
    const grade = Attempt.start({
      id: 'legacy',
      studentId: 'student-1',
      questions: [legacy],
      startedAt: new Date('2026-01-01T10:00:00.000Z'),
    }).submit(
      [{ questionId: 'q001', selectedOption: 0, timeSpentSeconds: 1 }],
      new Date('2026-01-01T10:01:00.000Z'),
    );

    expect(grade.responses[0]?.questionKind).toBe('mcq');
    expect(grade.correctCount).toBe(1);
  });

  test('saves and validates written answer drafts', () => {
    const attempt = started();
    const saved = attempt.saveDraft([
      {
        questionId: 'q001',
        selectedOption: null,
        timeSpentSeconds: 4,
        answerText: 'A short reply',
      },
    ]);
    expect(saved[0]?.answerText).toBe('A short reply');
    expect(attempt.draftAnswers[0]?.answerText).toBe('A short reply');

    expect(() =>
      attempt.saveDraft([
        {
          questionId: 'q001',
          selectedOption: null,
          timeSpentSeconds: 1,
          answerText: 'x'.repeat(4001),
        },
      ]),
    ).toThrow(BadRequestError);
    expect(() =>
      attempt.saveDraft([{ questionId: 'q001', selectedOption: null, timeSpentSeconds: -1 }]),
    ).toThrow(BadRequestError);
  });

  test('auto-grades short answers with normalised alternatives', () => {
    const grade = submittedGrade();
    const short = grade.responses.find((response) => response.questionId === 'q004')!;

    expect(short.questionKind).toBe('short_answer');
    expect(short.gradingStatus).toBe('graded');
    expect(short.isCorrect).toBe(true);
    expect(short.awardedMarks).toBe(100);
    expect(short.answerText).toBe('  JOULE!! ');
    expect(short.expectedAnswer).toBe('Joule | energy');
    expect(short.correctOption).toBe(-1);
  });

  test('treats an empty short answer as unanswered', () => {
    const grade = startedWithWritten().submit(
      [{ questionId: 'q004', selectedOption: null, timeSpentSeconds: 3, answerText: '   ' }],
      new Date('2026-01-01T10:01:00.000Z'),
    );
    const short = grade.responses.find((response) => response.questionId === 'q004')!;

    expect(short.gradingStatus).toBe('graded');
    expect(short.isCorrect).toBe(false);
    expect(grade.unansweredCount).toBe(2); // short answer + unanswered MCQ
  });

  test('marks a short answer without a reference answer for review', () => {
    const withoutExpected: AttemptQuestionSnapshot = {
      ...writtenQuestions[1]!,
      expectedAnswer: undefined,
    };
    const grade = Attempt.start({
      id: 'no-expected',
      studentId: 'student-1',
      questions: [withoutExpected],
      startedAt: new Date('2026-01-01T10:00:00.000Z'),
    }).submit(
      [{ questionId: 'q004', selectedOption: null, timeSpentSeconds: 2, answerText: 'Maybe' }],
      new Date('2026-01-01T10:01:00.000Z'),
    );

    expect(grade.responses[0]?.gradingStatus).toBe('pending_review');
    expect(grade.pendingReviewCount).toBe(1);
    expect(grade.gradedCount).toBe(0);
    expect(grade.percentage).toBe(0);
  });

  test('keeps pending long answers out of correctness counts and the denominator', () => {
    const grade = submittedGrade();
    const long = grade.responses.find((response) => response.questionId === 'q005')!;

    expect(long.questionKind).toBe('long_answer');
    expect(long.gradingStatus).toBe('pending_review');
    expect(long.isCorrect).toBe(false);
    expect(long.awardedMarks).toBe(0);
    expect(grade.total).toBe(3);
    expect(grade.pendingReviewCount).toBe(1);
    expect(grade.gradedCount).toBe(2);
    expect(grade.correctCount).toBe(2);
    expect(grade.wrongCount).toBe(0);
    expect(grade.unansweredCount).toBe(0);
    expect(grade.percentage).toBe(100);
  });

  test('groups results by question kind in a stable order', () => {
    const grade = submittedGrade();
    expect(grade.byQuestionKind.map((result) => result.questionKind)).toEqual([
      'mcq',
      'short_answer',
      'long_answer',
    ]);
    expect(grade.byQuestionKind[0]).toMatchObject({
      total: 1,
      correct: 1,
      pending: 0,
      percentage: 100,
    });
    expect(grade.byQuestionKind[1]).toMatchObject({
      total: 1,
      correct: 1,
      pending: 0,
      percentage: 100,
    });
    expect(grade.byQuestionKind[2]).toMatchObject({
      total: 0,
      correct: 0,
      pending: 1,
      percentage: 0,
    });
  });

  test('reviews a pending answer without mutating the original state', () => {
    const original = startedWithWritten();
    original.submit(
      [
        { questionId: 'q001', selectedOption: 0, timeSpentSeconds: 5 },
        { questionId: 'q004', selectedOption: null, timeSpentSeconds: 6, answerText: 'energy' },
        {
          questionId: 'q005',
          selectedOption: null,
          timeSpentSeconds: 9,
          answerText: 'A long reply',
        },
      ],
      new Date('2026-01-01T10:05:00.000Z'),
    );
    const before = original.snapshot;
    const reviewed = reviewResponse(before, 'q005', 75, 'Good example.');
    const response = reviewed.grade!.responses.find((item) => item.questionId === 'q005')!;

    expect(response.gradingStatus).toBe('graded');
    expect(response.isCorrect).toBe(true);
    expect(response.awardedMarks).toBe(75);
    expect(response.feedback).toBe('Good example.');
    expect(reviewed.grade!.pendingReviewCount).toBe(0);
    expect(reviewed.grade!.gradedCount).toBe(3);
    expect(reviewed.grade!.correctCount).toBe(3);
    expect(reviewed.grade!.percentage).toBe(100);
    expect(reviewed.grade!.byQuestionKind[2]).toMatchObject({
      questionKind: 'long_answer',
      total: 1,
      correct: 1,
      pending: 0,
      percentage: 100,
    });
    expect(before.grade!.pendingReviewCount).toBe(1);
    expect(before.grade!.responses.find((item) => item.questionId === 'q005')?.feedback).toBeNull();
  });

  test('review marks below fifty as incorrect', () => {
    const attempt = startedWithWritten();
    attempt.submit(
      [
        { questionId: 'q001', selectedOption: 0, timeSpentSeconds: 5 },
        { questionId: 'q004', selectedOption: null, timeSpentSeconds: 6, answerText: 'energy' },
        {
          questionId: 'q005',
          selectedOption: null,
          timeSpentSeconds: 9,
          answerText: 'A long reply',
        },
      ],
      new Date('2026-01-01T10:05:00.000Z'),
    );
    const grade = reviewResponse(attempt.snapshot, 'q005', 40, null).grade!;
    const response = grade.responses.find((item) => item.questionId === 'q005')!;

    expect(response.isCorrect).toBe(false);
    expect(grade.correctCount).toBe(2);
    expect(grade.wrongCount).toBe(1);
    expect(grade.gradedCount).toBe(3);
    expect(grade.percentage).toBeCloseTo(66.67, 1);
    expect(grade.byQuestionKind[2]).toMatchObject({ total: 1, correct: 0, pending: 0 });
  });

  test('rejects invalid review targets', () => {
    const attempt = startedWithWritten();
    attempt.submit(
      [
        { questionId: 'q001', selectedOption: 0, timeSpentSeconds: 5 },
        {
          questionId: 'q005',
          selectedOption: null,
          timeSpentSeconds: 9,
          answerText: 'A long reply',
        },
      ],
      new Date('2026-01-01T10:05:00.000Z'),
    );
    const state = attempt.snapshot;

    expect(() => reviewResponse(state, 'q999', 60, null)).toThrow(NotFoundError);
    expect(() => reviewResponse(state, 'q001', 60, null)).toThrow(ConflictError);
    expect(() => reviewResponse(state, 'q005', 101, null)).toThrow(BadRequestError);
  });
});
