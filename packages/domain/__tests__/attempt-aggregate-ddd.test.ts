import { describe, expect, test } from 'bun:test';
import { BadRequestError, ConflictError } from '../errors/app-error';
import type { AttemptQuestionSnapshot, AttemptState } from '../modules/attempt/attempt.aggregate';
import { Attempt } from '../modules/attempt/attempt.aggregate';

const questions: AttemptQuestionSnapshot[] = [
  {
    questionId: 'q001',
    categoryId: 'voltage',
    concept: 'voltage',
    difficulty: 'easy',
    questionKind: 'mcq',
    prompt: 'What is voltage?',
    options: ['A', 'B', 'C', 'D'],
    correctOption: 0,
  },
  {
    questionId: 'q002',
    categoryId: 'current',
    concept: 'current',
    difficulty: 'moderate',
    questionKind: 'mcq',
    prompt: 'What is current?',
    options: ['A', 'B', 'C', 'D'],
    correctOption: 1,
  },
];

const startInput = {
  id: 'attempt-1',
  studentId: 'student-1',
  questions,
  startedAt: new Date('2026-01-01T10:00:00.000Z'),
  expiresAt: new Date('2026-01-01T10:30:00.000Z'),
};

const create = () => Attempt.create(startInput);

describe('Attempt.create', () => {
  test('raises exactly one AttemptStartedEvent', () => {
    const attempt = create();
    const events = attempt.pullEvents();

    expect(events).toHaveLength(1);
    expect(events[0]?.type).toBe('quiz.attempt.started');
    expect(events[0]?.payload).toEqual({
      attemptId: 'attempt-1',
      studentId: 'student-1',
      questionCount: 2,
      startedAt: '2026-01-01T10:00:00.000Z',
    });
  });

  test('pullEvents clears the buffer after the first call', () => {
    const attempt = create();
    expect(attempt.pullEvents()).toHaveLength(1);
    expect(attempt.pullEvents()).toEqual([]);
  });

  test('rejects an attempt with no questions', () => {
    expect(() => Attempt.create({ ...startInput, questions: [] })).toThrow(BadRequestError);
  });
});

describe('Attempt.rehydrate', () => {
  test('accepts stored state that create() would refuse, and raises no event', () => {
    const stored: AttemptState = {
      id: 'legacy',
      studentId: 'student-1',
      status: 'submitted',
      questions: [],
      startedAt: new Date('not a real date'),
      submittedAt: null,
      expiresAt: null,
      draftAnswers: [{ questionId: 'gone', selectedOption: 99, timeSpentSeconds: -5 }],
      voidedAt: null,
      grade: null,
    };

    const attempt = Attempt.rehydrate(stored);

    expect(attempt.status).toBe('submitted');
    expect(attempt.pullEvents()).toEqual([]);
  });

  test('restore is the same as rehydrate', () => {
    expect(Attempt.restore(create().snapshot).id).toBe('attempt-1');
  });
});

describe('Attempt.recordAnswer', () => {
  test('raises exactly one AnswerRecordedEvent', () => {
    const attempt = create();
    attempt.pullEvents();

    attempt.recordAnswer(
      { questionId: 'q001', selectedOption: 2, timeSpentSeconds: 4 },
      new Date('2026-01-01T10:01:00.000Z'),
    );

    const events = attempt.pullEvents();
    expect(events).toHaveLength(1);
    expect(events[0]?.type).toBe('quiz.answer.recorded');
    expect(events[0]?.payload).toEqual({
      attemptId: 'attempt-1',
      questionId: 'q001',
      selectedOption: 2,
      recordedAt: '2026-01-01T10:01:00.000Z',
    });
  });

  test('a second answer for the same question replaces the first', () => {
    const attempt = create();
    attempt.pullEvents();

    attempt.recordAnswer({ questionId: 'q001', selectedOption: 0, timeSpentSeconds: 1 });
    attempt.recordAnswer({ questionId: 'q001', selectedOption: 3, timeSpentSeconds: 9 });

    expect(attempt.answersSnapshot()).toEqual([
      { questionId: 'q001', selectedOption: 3, timeSpentSeconds: 9 },
    ]);
  });

  test('rejects a question outside the attempt and an out-of-range option', () => {
    const attempt = create();
    expect(() =>
      attempt.recordAnswer({ questionId: 'q999', selectedOption: 0, timeSpentSeconds: 1 }),
    ).toThrow(BadRequestError);
    expect(() =>
      attempt.recordAnswer({ questionId: 'q001', selectedOption: 4, timeSpentSeconds: 1 }),
    ).toThrow(BadRequestError);
  });

  test('rejects a closed attempt', () => {
    const attempt = create();
    attempt.submit([], new Date('2026-01-01T10:05:00.000Z'));

    expect(() =>
      attempt.recordAnswer({ questionId: 'q001', selectedOption: 0, timeSpentSeconds: 1 }),
    ).toThrow(ConflictError);
  });
});

describe('Attempt.answersSnapshot', () => {
  test('returns a copy that cannot change the state', () => {
    const attempt = create();
    attempt.recordAnswer({ questionId: 'q001', selectedOption: 1, timeSpentSeconds: 2 });

    const snapshot = [...attempt.answersSnapshot()];
    snapshot[0]!.selectedOption = 3;

    expect(attempt.answersSnapshot()[0]?.selectedOption).toBe(1);
  });
});

describe('Attempt.submit', () => {
  test('raises exactly one AttemptSubmittedEvent after the recorded answers', () => {
    const attempt = create();
    attempt.recordAnswer({ questionId: 'q001', selectedOption: 0, timeSpentSeconds: 3 });

    attempt.submit(
      [{ questionId: 'q001', selectedOption: 0, timeSpentSeconds: 3 }],
      new Date('2026-01-01T10:02:00.000Z'),
    );

    const events = attempt.pullEvents();
    expect(events.map((event) => event.type)).toEqual([
      'quiz.attempt.started',
      'quiz.answer.recorded',
      'quiz.attempt.submitted',
    ]);

    const submitted = events[2]!;
    expect(submitted.payload).toMatchObject({
      attemptId: 'attempt-1',
      studentId: 'student-1',
      correctCount: 1,
      wrongCount: 0,
      unansweredCount: 1,
      percentage: 50,
      submittedAt: '2026-01-01T10:02:00.000Z',
    });
  });
});

describe('Attempt.expire', () => {
  test('raises exactly one AttemptExpiredEvent after the deadline', () => {
    const attempt = create();
    attempt.pullEvents();

    attempt.expire(new Date('2026-01-01T10:31:00.000Z'));

    const events = attempt.pullEvents();
    expect(events).toHaveLength(1);
    expect(events[0]?.type).toBe('quiz.attempt.expired');
    expect(events[0]?.payload).toEqual({
      attemptId: 'attempt-1',
      studentId: 'student-1',
      expiresAt: '2026-01-01T10:30:00.000Z',
      expiredAt: '2026-01-01T10:31:00.000Z',
    });
    expect(attempt.snapshot.voidedAt?.toISOString()).toBe('2026-01-01T10:31:00.000Z');
  });

  test('refuses to expire before the deadline', () => {
    const attempt = create();
    expect(() => attempt.expire(new Date('2026-01-01T10:00:01.000Z'))).toThrow(BadRequestError);
  });

  test('closes only once', () => {
    const attempt = create();
    attempt.expire(new Date('2026-01-01T10:31:00.000Z'));
    expect(() => attempt.expire(new Date('2026-01-01T10:32:00.000Z'))).toThrow(ConflictError);
  });

  test('a submitted attempt cannot expire', () => {
    const attempt = create();
    attempt.submit([], new Date('2026-01-01T10:05:00.000Z'));
    expect(() => attempt.expire(new Date('2026-01-01T10:31:00.000Z'))).toThrow(ConflictError);
  });

  test('an attempt without a deadline cannot expire', () => {
    const attempt = Attempt.create({ ...startInput, expiresAt: null });
    expect(() => attempt.expire(new Date('2026-01-01T10:31:00.000Z'))).toThrow(BadRequestError);
  });
});

describe('Attempt.saveDraft', () => {
  test('raises one event for the whole autosave', () => {
    const attempt = create();
    attempt.pullEvents();

    attempt.saveDraft([
      { questionId: 'q001', selectedOption: 0, timeSpentSeconds: 1 },
      { questionId: 'q002', selectedOption: 1, timeSpentSeconds: 2 },
    ]);

    expect(attempt.pullEvents()).toHaveLength(1);
    expect(attempt.answersSnapshot()).toHaveLength(2);
  });
});
