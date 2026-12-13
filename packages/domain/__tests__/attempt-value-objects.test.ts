import { describe, expect, test } from 'bun:test';
import { BadRequestError } from '../errors/app-error';
import { AnswerRecordedEvent } from '../modules/attempt/events/answer-recorded.event';
import { AttemptExpiredEvent } from '../modules/attempt/events/attempt-expired.event';
import { AttemptStartedEvent } from '../modules/attempt/events/attempt-started.event';
import { AttemptSubmittedEvent } from '../modules/attempt/events/attempt-submitted.event';
import { AnswerVO } from '../modules/attempt/value-objects/attempt-answer.vo';
import { AttemptId } from '../modules/attempt/value-objects/attempt-id.vo';
import { ScoreVO } from '../value-objects/score.vo';

describe('AttemptId', () => {
  test('create trims and keeps the value', () => {
    expect(AttemptId.create(' attempt-1 ').value).toBe('attempt-1');
  });

  test('create rejects an empty id', () => {
    expect(() => AttemptId.create('   ')).toThrow(BadRequestError);
    expect(() => AttemptId.create(undefined as unknown as string)).toThrow(BadRequestError);
  });

  test('rehydrate accepts any stored value without validation', () => {
    expect(AttemptId.rehydrate('').value).toBe('');
    expect(AttemptId.rehydrate('legacy::id with spaces').toString()).toBe('legacy::id with spaces');
  });

  test('equals compares the value', () => {
    expect(AttemptId.create('a').equals(AttemptId.create('a'))).toBe(true);
    expect(AttemptId.create('a').equals(AttemptId.create('b'))).toBe(false);
  });
});

describe('AnswerVO', () => {
  test('accepts options 0 to 3 and null', () => {
    for (const option of [0, 1, 2, 3, null]) {
      expect(AnswerVO.create('q1', option).selectedOption).toBe(option);
    }
  });

  test('create(99, 4) throws', () => {
    expect(() => AnswerVO.create('q99', 4)).toThrow(BadRequestError);
  });

  test('rejects a negative or fractional option', () => {
    expect(() => AnswerVO.create('q1', -1)).toThrow(BadRequestError);
    expect(() => AnswerVO.create('q1', 1.5)).toThrow(BadRequestError);
  });

  test('rejects an empty question id', () => {
    expect(() => AnswerVO.create('  ', 0)).toThrow(BadRequestError);
  });

  test('rehydrate skips validation', () => {
    expect(AnswerVO.rehydrate('q1', 9).selectedOption).toBe(9);
    expect(AnswerVO.rehydrate('', null).questionId).toBe('');
  });

  test('hasSelection is false only for a written answer', () => {
    expect(AnswerVO.create('q1', 0).hasSelection).toBe(true);
    expect(AnswerVO.create('q1', null).hasSelection).toBe(false);
  });
});

describe('ScoreVO', () => {
  test('create(-1, 50) throws', () => {
    expect(() => ScoreVO.create(-1, 50)).toThrow(BadRequestError);
  });

  test('rejects a score above the total and non-whole numbers', () => {
    expect(() => ScoreVO.create(51, 50)).toThrow(BadRequestError);
    expect(() => ScoreVO.create(1.5, 50)).toThrow(BadRequestError);
  });

  test('keeps the existing percentage rounding', () => {
    expect(ScoreVO.create(1, 3).percentage).toBe(33.33);
    expect(ScoreVO.create(0, 0).percentage).toBe(0);
    expect(ScoreVO.create(40, 50).wrong).toBe(10);
  });
});

describe('attempt events', () => {
  test('carry a type, a date, and a plain-data payload', () => {
    const occurredOn = new Date('2026-01-01T10:00:00.000Z');
    const started = new AttemptStartedEvent(
      {
        attemptId: 'attempt-1',
        studentId: 'student-1',
        questionCount: 5,
        startedAt: occurredOn.toISOString(),
      },
      occurredOn,
    );
    const recorded = new AnswerRecordedEvent(
      {
        attemptId: 'attempt-1',
        questionId: 'q1',
        selectedOption: 2,
        recordedAt: occurredOn.toISOString(),
      },
      occurredOn,
    );
    const submitted = new AttemptSubmittedEvent(
      {
        attemptId: 'attempt-1',
        studentId: 'student-1',
        correctCount: 1,
        wrongCount: 0,
        unansweredCount: 0,
        pendingReviewCount: 0,
        percentage: 100,
        submittedAt: occurredOn.toISOString(),
      },
      occurredOn,
    );
    const expired = new AttemptExpiredEvent(
      {
        attemptId: 'attempt-1',
        studentId: 'student-1',
        expiresAt: occurredOn.toISOString(),
        expiredAt: occurredOn.toISOString(),
      },
      occurredOn,
    );

    expect([started, recorded, submitted, expired].map((event) => event.type)).toEqual([
      'quiz.attempt.started',
      'quiz.answer.recorded',
      'quiz.attempt.submitted',
      'quiz.attempt.expired',
    ]);
    for (const event of [started, recorded, submitted, expired]) {
      expect(event.occurredOn).toBe(occurredOn);
      expect(JSON.parse(JSON.stringify(event.payload))).toEqual(event.payload);
    }
  });
});
