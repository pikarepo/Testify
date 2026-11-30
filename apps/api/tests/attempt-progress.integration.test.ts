import { describe, expect, test } from 'bun:test';
import type { PostgrestError, SupabaseClient } from '@supabase/supabase-js';
import { BadRequestError, ConflictError, type SubmittedAnswer } from 'app-domain';
import {
  AttemptRepository,
  resetAttemptRevisionCache,
  serializeDraftAnswers,
  shouldRetryDraftWithoutRevision,
} from '../modules/attempt/infrastructure/attempt.repository';

/** Deterministic guard tests: no live Supabase or dev server is required. */

interface Response {
  data: { id: string } | null;
  error: PostgrestError | null;
}

function dbError(code: string, message: string): PostgrestError {
  return { code, message, details: '', hint: '' } as PostgrestError;
}

class FakeQuery {
  payload: Record<string, unknown> = {};
  filters: Array<{ operation: string; column: string; value: unknown }> = [];

  constructor(private readonly response: Response) {}

  update(payload: Record<string, unknown>) {
    this.payload = payload;
    return this;
  }

  eq(column: string, value: unknown) {
    this.filters.push({ operation: 'eq', column, value });
    return this;
  }

  is(column: string, value: unknown) {
    this.filters.push({ operation: 'is', column, value });
    return this;
  }

  select() {
    return this;
  }

  maybeSingle(): Promise<Response> {
    return Promise.resolve(this.response);
  }
}

class FakeClient {
  readonly queries: FakeQuery[] = [];

  constructor(private readonly responses: Response[]) {}

  from(table: string) {
    if (table !== 'attempts') throw new Error(`Unexpected table: ${table}`);
    const query = new FakeQuery(this.responses[this.queries.length] ?? { data: null, error: null });
    this.queries.push(query);
    return query;
  }
}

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

function repository(responses: Response[]): { repo: AttemptRepository; client: FakeClient } {
  const client = new FakeClient(responses);
  return { repo: new AttemptRepository(() => client as unknown as SupabaseClient), client };
}

function save(repo: AttemptRepository, expectedAnswers?: SubmittedAnswer[]) {
  return repo.saveProgress({
    attemptId: 'attempt-1',
    studentId: 'student-1',
    answers: mcqDraft,
    savedAt: new Date('2026-11-30T12:00:00.000Z'),
    ...(expectedAnswers === undefined ? {} : { expectedAnswers }),
    expectedSavedAt: new Date('2026-11-30T11:59:00.000Z'),
  });
}

describe('attempt progress draft guard', () => {
  test('serialises written and MCQ drafts as a JSON literal, not [object Object]', () => {
    expect(JSON.parse(serializeDraftAnswers(writtenDraft))).toEqual(writtenDraft);
    expect(JSON.parse(serializeDraftAnswers(mcqDraft))).toEqual(mcqDraft);
    expect(serializeDraftAnswers(mcqDraft)).toBe(
      '[{"questionId":"mcq-1","selectedOption":2,"timeSpentSeconds":4}]',
    );
    expect(() =>
      serializeDraftAnswers([{ ...mcqDraft[0]!, timeSpentSeconds: 1n } as never]),
    ).toThrow(BadRequestError);
    expect(() => serializeDraftAnswers(null as never)).toThrow(BadRequestError);
  });

  test('recognises schema and generic 400 revision failures, but not data errors', () => {
    expect(shouldRetryDraftWithoutRevision(dbError('42703', 'column updated_at does not exist'))).toBe(
      true,
    );
    expect(shouldRetryDraftWithoutRevision(dbError('PGRST204', 'updated_at missing'))).toBe(true);
    expect(shouldRetryDraftWithoutRevision(dbError('400', 'Bad Request'))).toBe(true);
    expect(shouldRetryDraftWithoutRevision(dbError('22P02', 'invalid input syntax for type json'))).toBe(
      true,
    );
    expect(
      shouldRetryDraftWithoutRevision(dbError('23514', 'new row violates check constraint')),
    ).toBe(false);
    expect(shouldRetryDraftWithoutRevision(null)).toBe(false);
  });

  test('retries a generic Bad Request without the revision column, keeping every other guard', async () => {
    resetAttemptRevisionCache();
    const { repo, client } = repository([
      { data: null, error: dbError('400', 'Bad Request') },
      { data: { id: 'attempt-1' }, error: null },
    ]);

    await save(repo, writtenDraft);

    expect(client.queries).toHaveLength(2);
    expect(client.queries[0]!.payload.updated_at).toBe('2026-11-30T12:00:00.000Z');
    expect(client.queries[1]!.payload).toEqual({ draft_answers: mcqDraft });
    expect(client.queries[1]!.filters.some((filter) => filter.column === 'updated_at')).toBe(false);
    expect(client.queries[1]!.filters).toContainEqual({
      operation: 'eq',
      column: 'draft_answers',
      value: serializeDraftAnswers(writtenDraft),
    });
    expect(client.queries[1]!.filters).toContainEqual({
      operation: 'eq',
      column: 'student_id',
      value: 'student-1',
    });
    expect(client.queries[1]!.filters).toContainEqual({
      operation: 'eq',
      column: 'status',
      value: 'in_progress',
    });
    expect(client.queries[1]!.filters).toContainEqual({
      operation: 'is',
      column: 'voided_at',
      value: null,
    });
  });

  test('a stale draft after the retry is a 409, never a silent 200', async () => {
    resetAttemptRevisionCache();
    const { repo, client } = repository([
      { data: null, error: dbError('400', 'Bad Request') },
      { data: null, error: null },
    ]);

    const error = await save(repo, writtenDraft).catch((cause) => cause);
    expect(error).toBeInstanceOf(ConflictError);
    expect(error.status).toBe(409);
    expect(client.queries).toHaveLength(2);
  });

  test('does not hide a genuine data error behind a retry', async () => {
    resetAttemptRevisionCache();
    const { repo, client } = repository([
      { data: null, error: dbError('23514', 'new row violates check constraint') },
    ]);

    await expect(save(repo, [])).rejects.toMatchObject({ status: 500 });
    expect(client.queries).toHaveLength(1);
  });
});
