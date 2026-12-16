import { afterAll, beforeEach, describe, expect, mock, test } from 'bun:test';
import type { AttemptGrade, SubmittedAnswer } from 'app-domain';
import { BadRequestError, ConflictError } from 'app-domain';

/** Deterministic guard tests: the `lib/db` module is mocked, so no live DB is required. */

interface DbCall {
  text: string;
  params: unknown[];
  fallback: string;
}

let queryOneResponse: unknown = { id: 'attempt-1' };
let queryOneError: unknown = null;
const queryOneCalls: DbCall[] = [];
const queryCalls: DbCall[] = [];
const executeCalls: DbCall[] = [];

function record(calls: DbCall[], text: string, params: unknown[], fallback: string): void {
  calls.push({ text, params, fallback });
}

// Mock before importing the repository so its `lib/db` imports resolve here.
mock.module('../lib/db', () => ({
  query: async (text: string, params: unknown[], fallback: string) => {
    record(queryCalls, text, params, fallback);
    return [];
  },
  queryOne: async (text: string, params: unknown[], fallback: string) => {
    record(queryOneCalls, text, params, fallback);
    if (queryOneError) throw queryOneError;
    return queryOneResponse;
  },
  execute: async (text: string, params: unknown[], fallback: string) => {
    record(executeCalls, text, params, fallback);
    return 1;
  },
  transaction: async (work: (client: unknown) => Promise<unknown>) =>
    work({ query: async () => ({ rows: [], rowCount: 0 }) }),
  // The partial mock must cover every export other test files import from
  // `lib/db`; bun keeps module mocks for the rest of the run.
  requireRow: <T>(row: T | null | undefined, fallback: string): T => {
    if (row === null || row === undefined) throw new Error(fallback);
    return row;
  },
}));

const { AttemptRepository, serializeDraftAnswers } = await import(
  '../modules/attempt/infrastructure/repositories/attempt.repository'
);

// Drop the mock when this file ends, so later files in the same bun run get the
// real database helpers instead of the fake ones.
afterAll(() => mock.restore());

const mcqDraft: SubmittedAnswer[] = [
  { questionId: 'mcq-1', selectedOption: 2, timeSpentSeconds: 4 },
];
const writtenDraft: SubmittedAnswer[] = [
  {
    questionId: 'written-1',
    selectedOption: null,
    timeSpentSeconds: 9,
    answerText: 'A + B "quoted"\nsecond line ✓',
    answerHint: 'server hint',
  } as SubmittedAnswer,
];

function save(
  repo: InstanceType<typeof AttemptRepository>,
  overrides: Partial<Parameters<InstanceType<typeof AttemptRepository>['saveProgress']>[0]> = {},
) {
  return repo.saveProgress({
    attemptId: 'attempt-1',
    studentId: 'student-1',
    answers: mcqDraft,
    savedAt: new Date('2026-11-30T12:00:00.000Z'),
    expectedAnswers: writtenDraft,
    expectedSavedAt: new Date('2026-11-30T11:59:00.000Z'),
    currentIndex: 2,
    ...overrides,
  });
}

beforeEach(() => {
  queryOneResponse = { id: 'attempt-1' };
  queryOneError = null;
  queryOneCalls.length = 0;
  queryCalls.length = 0;
  executeCalls.length = 0;
});

describe('serializeDraftAnswers', () => {
  test('serialises written and MCQ drafts as a JSON literal, not [object Object]', () => {
    expect(JSON.parse(serializeDraftAnswers(writtenDraft))).toEqual(writtenDraft);
    expect(JSON.parse(serializeDraftAnswers(mcqDraft))).toEqual(mcqDraft);
    expect(serializeDraftAnswers(mcqDraft)).toBe(
      '[{"questionId":"mcq-1","selectedOption":2,"timeSpentSeconds":4}]',
    );
  });

  test('rejects bigint values instead of emitting invalid JSON', () => {
    expect(() =>
      serializeDraftAnswers([{ ...mcqDraft[0]!, timeSpentSeconds: 1n } as never]),
    ).toThrow(BadRequestError);
  });

  test('rejects a null draft', () => {
    expect(() => serializeDraftAnswers(null as never)).toThrow(BadRequestError);
  });
});

describe('attempt progress draft guard', () => {
  test('saves a draft with one guarded statement and the expected parameters', async () => {
    const repo = new AttemptRepository();

    await save(repo);

    expect(queryOneCalls).toHaveLength(1);
    expect(queryCalls).toHaveLength(0);
    expect(executeCalls).toHaveLength(0);

    const call = queryOneCalls[0]!;
    expect(call.text).toContain('update public.attempts');
    expect(call.text).toContain('draft_answers = $3::jsonb');
    expect(call.text).toContain('updated_at = $4');
    expect(call.text).toContain('id = $1');
    expect(call.text).toContain('student_id = $2');
    expect(call.text).toContain("status = 'in_progress'");
    expect(call.text).toContain('voided_at is null');
    expect(call.text).toContain('draft_answers = $5::jsonb');
    expect(call.text).toContain('updated_at = $6');
    expect(call.text).toContain('current_index = coalesce($7::int, current_index)');

    expect(call.params).toEqual([
      'attempt-1',
      'student-1',
      serializeDraftAnswers(mcqDraft),
      '2026-11-30T12:00:00.000Z',
      serializeDraftAnswers(writtenDraft),
      '2026-11-30T11:59:00.000Z',
      2,
    ]);
  });

  test('sends null compare-and-set parameters when no expectations are supplied', async () => {
    const repo = new AttemptRepository();

    await repo.saveProgress({
      attemptId: 'attempt-1',
      studentId: 'student-1',
      answers: mcqDraft,
      savedAt: new Date('2026-11-30T12:00:00.000Z'),
    });

    expect(queryOneCalls).toHaveLength(1);
    const params = queryOneCalls[0]?.params;
    expect(params).toHaveLength(7);
    expect(params[4]).toBeNull();
    expect(params[5]).toBeNull();
    // No position supplied: the stored position is left untouched.
    expect(params[6]).toBeNull();
  });

  test('a stale draft is a 409, never a silent 200', async () => {
    queryOneResponse = null;
    const repo = new AttemptRepository();

    const error = await save(repo).catch((cause) => cause);

    expect(error).toBeInstanceOf(ConflictError);
    expect(error.status).toBe(409);
    expect(queryOneCalls).toHaveLength(1);
  });

  test('an invalid expectedSavedAt is a 400 and never reaches the database', async () => {
    const repo = new AttemptRepository();

    const error = await save(repo, {
      expectedSavedAt: new Date('not-a-date'),
    }).catch((cause) => cause);

    expect(error).toBeInstanceOf(BadRequestError);
    expect(queryOneCalls).toHaveLength(0);
    expect(queryCalls).toHaveLength(0);
    expect(executeCalls).toHaveLength(0);
  });
});

describe('AttemptRepository.submit', () => {
  function grade(): AttemptGrade {
    return {
      total: 2,
      correctCount: 1,
      wrongCount: 0,
      unansweredCount: 1,
      pendingReviewCount: 0,
      gradedCount: 1,
      score: 1,
      percentage: 50,
      durationSeconds: 30,
      concepts: [],
      difficulties: [],
      byQuestionKind: [],
      responses: [],
    };
  }

  test('issues exactly one submit_attempt call with 11 parameters', async () => {
    const repo = new AttemptRepository();

    await repo.submit({
      attemptId: 'attempt-1',
      studentId: 'student-1',
      submittedAt: new Date('2026-11-30T12:00:00.000Z'),
      grade: grade(),
    });

    expect(queryOneCalls).toHaveLength(1);
    expect(executeCalls).toHaveLength(0);

    const call = queryOneCalls[0]!;
    expect(call.text).toContain('public.submit_attempt');
    expect(call.params).toHaveLength(11);
    expect(call.params[0]).toBe('attempt-1');
    expect(call.params[1]).toBe('student-1');
    expect(call.params[2]).toBe('2026-11-30T12:00:00.000Z');
  });

  test('maps an ATTEMPT_NOT_SUBMITTABLE failure to a 409 conflict', async () => {
    const repo = new AttemptRepository();
    queryOneError = Object.assign(new Error('ATTEMPT_NOT_SUBMITTABLE'), {
      databaseCode: 'P0001',
    });

    const error = await repo
      .submit({
        attemptId: 'attempt-1',
        studentId: 'student-1',
        submittedAt: new Date('2026-11-30T12:00:00.000Z'),
        grade: grade(),
      })
      .catch((cause) => cause);

    expect(error).toBeInstanceOf(ConflictError);
    expect(error.status).toBe(409);
  });
});
