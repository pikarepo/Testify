import {
  BadRequestError,
  ConflictError,
  normalizeQuestionKind,
  normalizeQuestionType,
} from 'app-domain';
import type {
  AttemptGrade,
  AttemptQuestionSnapshot,
  AttemptState,
  AttemptStatus,
  AttemptSummary,
  GradedResponse,
  IAttemptRepository,
  SubmittedAnswer,
} from 'app-domain';
import type { PostgrestError, SupabaseClient } from '@supabase/supabase-js';
import { fetchAllPages } from '../../../lib/pagination';
import { failOnDbError } from '../../../lib/supabase-errors';
import { getSupabaseAdmin } from '../../../lib/supabase';

/** Lightweight attempt metadata kept alongside the domain state. */
interface AttemptScopeMeta {
  subjectId?: string | null;
  chapterId?: string | null;
  midtermId?: string | null;
  assignmentId?: string | null;
}

type StoredAttemptState = AttemptState & AttemptScopeMeta;

interface AttemptRow {
  id: string;
  student_id: string;
  status: AttemptStatus;
  questions: AttemptQuestionSnapshot[];
  question_count: number;
  correct_count: number;
  wrong_count: number;
  unanswered_count: number;
  percentage: number | string;
  duration_seconds: number;
  started_at: string;
  submitted_at: string | null;
  expires_at: string | null;
  draft_answers: SubmittedAnswer[];
  voided_at: string | null;
  void_reason: string | null;
  extended_seconds: number;
  midterm_id?: string | null;
  assignment_id?: string | null;
  subject_id?: string | null;
  chapter_id?: string | null;
  pending_review_count?: number;
}

interface ResponseRow {
  question_id: string;
  category_id: string;
  concept: string;
  difficulty: GradedResponse['difficulty'];
  prompt: string;
  options: string[];
  selected_option: number | null;
  correct_option: number | null;
  is_correct: boolean;
  time_spent_seconds: number;
  position: number;
  question_kind?: string | null;
  /** Optional: older deployments have no style column on attempt_responses. */
  type?: string | null;
  answer_text?: string | null;
  grading_status?: string | null;
  awarded_marks?: number | string | null;
  feedback?: string | null;
  expected_answer?: string | null;
  subject_id?: string | null;
  midterm_id?: string | null;
}

const BASE_ATTEMPT_COLUMNS =
  'id, student_id, status, questions, question_count, correct_count, wrong_count, unanswered_count, percentage, duration_seconds, started_at, submitted_at, expires_at, draft_answers, voided_at, void_reason, extended_seconds';
const ATTEMPT_COLUMNS =
  `${BASE_ATTEMPT_COLUMNS}, subject_id, chapter_id, midterm_id, assignment_id, pending_review_count`;

const BASE_RESPONSE_COLUMNS =
  'question_id, category_id, concept, difficulty, prompt, options, selected_option, correct_option, is_correct, time_spent_seconds, position';
const RESPONSE_COLUMNS =
  `${BASE_RESPONSE_COLUMNS}, question_kind, answer_text, grading_status, awarded_marks, feedback, expected_answer, subject_id, midterm_id`;
const RESPONSE_COLUMNS_WITHOUT_EXPECTED =
  `${BASE_RESPONSE_COLUMNS}, question_kind, answer_text, grading_status, awarded_marks, feedback, subject_id, midterm_id`;
// `attempt_responses.type` is not present in every deployed migration state.
const RESPONSE_COLUMNS_WITH_TYPE = `${RESPONSE_COLUMNS}, type`;
const RESPONSE_COLUMNS_WITHOUT_EXPECTED_WITH_TYPE = `${RESPONSE_COLUMNS_WITHOUT_EXPECTED}, type`;

/** Guard fields accepted by the concrete repository in addition to the domain port. */
interface SaveProgressInput {
  attemptId: string;
  studentId: string;
  answers: SubmittedAnswer[];
  savedAt: Date;
  expectedAnswers?: SubmittedAnswer[];
  expectedSavedAt?: Date;
}

type SaveSubmissionInput = Parameters<IAttemptRepository['saveSubmission']>[0] & {
  subjectId?: string | null;
  midtermId?: string | null;
};

interface MarkVoidedInput {
  attemptId: string;
  voidedAt: Date;
  reason: string | null;
  onlyInProgress?: boolean;
}

interface ResponseContext {
  subjectId?: string | null;
  midtermId?: string | null;
}

function hasDatabaseCode(error: unknown, code: string): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const candidate = error as { databaseCode?: unknown; code?: unknown };
  return candidate.databaseCode === code || candidate.code === code;
}

function isMissingColumn(
  error: { code?: string; message?: string } | null,
  names: string[],
): boolean {
  if (!error) return false;
  if (error.code === '42703' || error.code === 'PGRST204') return true;
  if (typeof error.message !== 'string') return false;
  const lower = error.message.toLowerCase();
  return names.some((name) => lower.includes(name));
}

function isMissingRevisionColumn(error: { code?: string; message?: string } | null): boolean {
  return isMissingColumn(error, ['updated_at']);
}

/** Only retry without `type` when that specific optional column is missing. */
function isMissingResponseTypeColumn(error: { code?: string; message?: string } | null): boolean {
  if (!error || (error.code !== '42703' && error.code !== 'PGRST204')) return false;
  return typeof error.message === 'string' && error.message.toLowerCase().includes('type');
}

/**
 * PostgREST compares a json/jsonb column with a JSON *literal string*, not with
 * a JavaScript array. Reject unserialisable drafts here instead of letting
 * them become `[object Object]`/an empty string in the filter. Written drafts
 * (`answerText`, any snapshot-only keys such as `answerHint`, nulls) and MCQ
 * drafts go through the same path, so the literal matches what the update
 * wrote. `undefined` keys are dropped exactly as supabase-js does for the
 * payload, so an older row without `answerText` still compares equal.
 */
export function serializeDraftAnswers(answers: SubmittedAnswer[]): string {
  if (!Array.isArray(answers)) {
    throw new BadRequestError('Draft answers must be a list.');
  }
  try {
    return JSON.stringify(answers, (_key, value) => {
      if (typeof value === 'bigint') {
        throw new BadRequestError('Draft answers contain an unsupported number.');
      }
      return value;
    });
  } catch (cause) {
    if (cause instanceof BadRequestError) throw cause;
    throw new BadRequestError('Draft answers could not be serialised.');
  }
}

/**
 * A revision-bearing save can fail because `updated_at` is absent from the
 * schema cache, or because PostgREST/Kong collapses a bad jsonb/timestamptz
 * filter into a generic 400 "Bad Request" that does not name the column.
 * Retrying drops only the revision column: the draft compare-and-set and all
 * ownership/status guards stay in place, so an invalid payload still fails
 * and a stale draft still returns 409.
 */
export function shouldRetryDraftWithoutRevision(error: PostgrestError | null): boolean {
  if (!error) return false;
  if (isMissingRevisionColumn(error)) return true;

  const code = String(error.code ?? '').toUpperCase();
  const message = String(error.message ?? '').toLowerCase();
  const numericCode = Number(error.code);

  return (
    code.startsWith('PGRST') ||
    code === '22P02' || // invalid input syntax for jsonb/timestamptz literal
    code === '22007' || // invalid datetime format
    (Number.isFinite(numericCode) && numericCode >= 400 && numericCode < 500) ||
    message.includes('bad request') ||
    message.includes('precondition') ||
    message.includes('updated_at')
  );
}

/** Test seam: revision-column detection is process-wide, like the cache below. */
export function resetAttemptRevisionCache(): void {
  attemptsRevisionColumnAvailable = null;
}

function isMissingAttemptColumn(error: { code?: string; message?: string } | null): boolean {
  return isMissingColumn(error, [
    'midterm_id',
    'assignment_id',
    'pending_review_count',
    'subject_id',
    'chapter_id',
  ]);
}

/**
 * Attempts predate a revision column. Remember the probe result so autosaves do
 * not keep paying for a failed update once the schema is known to lack it.
 */
let attemptsRevisionColumnAvailable: boolean | null = null;

/** Attempt attribution columns arrived with migration 0018. */
let attemptMetaColumnsAvailable: boolean | null = null;

function attemptColumns(): string {
  return attemptMetaColumnsAvailable === false ? BASE_ATTEMPT_COLUMNS : ATTEMPT_COLUMNS;
}

async function readAttemptRow(
  build: (columns: string) => PromiseLike<{
    data: AttemptRow | null;
    error: PostgrestError | null;
  }>,
  fallback: string,
): Promise<AttemptRow | null> {
  let result = await build(attemptColumns());
  if (attemptMetaColumnsAvailable !== false && isMissingAttemptColumn(result.error)) {
    attemptMetaColumnsAvailable = false;
    result = await build(BASE_ATTEMPT_COLUMNS);
  }
  failOnDbError(result.error, fallback);
  return result.data;
}

async function readAttemptRows(
  build: (columns: string) => PromiseLike<{
    data: AttemptRow[] | null;
    error: PostgrestError | null;
  }>,
  fallback: string,
): Promise<AttemptRow[]> {
  let result = await build(attemptColumns());
  if (attemptMetaColumnsAvailable !== false && isMissingAttemptColumn(result.error)) {
    attemptMetaColumnsAvailable = false;
    result = await build(BASE_ATTEMPT_COLUMNS);
  }
  failOnDbError(result.error, fallback);
  return result.data ?? [];
}

async function readResponseRows(
  attemptId: string,
  fallback: string,
  db: () => SupabaseClient = getSupabaseAdmin,
): Promise<ResponseRow[]> {
  const query = (columns: string) =>
    db()
      .from('attempt_responses')
      .select(columns)
      .eq('attempt_id', attemptId)
      .order('position', { ascending: true })
      .returns<ResponseRow[]>();

  let includeType = true;
  let result = await query(RESPONSE_COLUMNS_WITH_TYPE);
  if (isMissingResponseTypeColumn(result.error)) {
    includeType = false;
    result = await query(RESPONSE_COLUMNS);
  }
  if (isMissingColumn(result.error, ['expected_answer'])) {
    result = await query(
      includeType ? RESPONSE_COLUMNS_WITHOUT_EXPECTED_WITH_TYPE : RESPONSE_COLUMNS_WITHOUT_EXPECTED,
    );
  }
  if (
    isMissingColumn(result.error, [
      'question_kind',
      'answer_text',
      'grading_status',
      'awarded_marks',
      'feedback',
      'subject_id',
      'midterm_id',
    ])
  ) {
    result = await query(BASE_RESPONSE_COLUMNS);
  }
  failOnDbError(result.error, fallback);
  return result.data ?? [];
}

function toGradedResponse(row: ResponseRow): GradedResponse {
  return {
    position: row.position,
    questionId: row.question_id,
    categoryId: row.category_id,
    concept: row.concept,
    difficulty: row.difficulty,
    // Older rows have no style column; leave the field absent in that case.
    ...(row.type ? { type: normalizeQuestionType(row.type) } : {}),
    questionKind: normalizeQuestionKind(row.question_kind),
    prompt: row.prompt,
    options: row.options ?? [],
    selectedOption: row.selected_option ?? null,
    // Written questions intentionally have no selectable option.
    correctOption: row.correct_option ?? -1,
    answerText: row.answer_text ?? null,
    isCorrect: row.is_correct ?? false,
    gradingStatus: row.grading_status === 'pending_review' ? 'pending_review' : 'graded',
    awardedMarks: Number(row.awarded_marks ?? 0) || 0,
    feedback: row.feedback ?? null,
    expectedAnswer: row.expected_answer ?? null,
    timeSpentSeconds: row.time_spent_seconds ?? 0,
  };
}

/**
 * The submit_attempt SQL function reads these fields from JSON with
 * jsonb_to_recordset, so the payload must use the database's snake_case names.
 */
export function toAttemptResponseRows(
  responses: GradedResponse[],
  context: ResponseContext = {},
) {
  return responses.map((response) => ({
    question_id: response.questionId,
    category_id: response.categoryId,
    concept: response.concept,
    difficulty: response.difficulty,
    prompt: response.prompt,
    options: response.options,
    selected_option: response.selectedOption,
    correct_option: response.correctOption,
    is_correct: response.isCorrect,
    time_spent_seconds: response.timeSpentSeconds,
    position: response.position,
    question_kind: response.questionKind ?? 'mcq',
    answer_text: response.answerText ?? null,
    grading_status: response.gradingStatus ?? 'graded',
    awarded_marks: response.awardedMarks ?? 0,
    feedback: response.feedback ?? null,
    expected_answer: response.expectedAnswer ?? null,
    subject_id: context.subjectId ?? null,
    midterm_id: context.midtermId ?? null,
  }));
}

function toSummary(row: AttemptRow): AttemptSummary {
  return {
    id: row.id,
    studentId: row.student_id,
    status: row.status,
    questionCount: row.question_count,
    correctCount: row.correct_count,
    wrongCount: row.wrong_count,
    unansweredCount: row.unanswered_count,
    percentage: Number(row.percentage),
    startedAt: row.started_at,
    submittedAt: row.submitted_at,
    durationSeconds: row.duration_seconds,
    expiresAt: row.expires_at,
    voidedAt: row.voided_at,
    voidReason: row.void_reason,
    extendedSeconds: row.extended_seconds,
    pendingReviewCount: row.pending_review_count ?? 0,
    subjectId: row.subject_id ?? null,
    midtermId: row.midterm_id ?? null,
    assignmentId: row.assignment_id ?? null,
  };
}

function toState(row: AttemptRow): StoredAttemptState {
  return {
    id: row.id,
    studentId: row.student_id,
    status: row.status,
    questions: row.questions,
    startedAt: new Date(row.started_at),
    submittedAt: row.submitted_at ? new Date(row.submitted_at) : null,
    expiresAt: row.expires_at ? new Date(row.expires_at) : null,
    draftAnswers: row.draft_answers ?? [],
    voidedAt: row.voided_at ? new Date(row.voided_at) : null,
    grade: null,
    subjectId: row.subject_id ?? null,
    chapterId: row.chapter_id ?? null,
    midtermId: row.midterm_id ?? null,
    assignmentId: row.assignment_id ?? null,
  };
}

export class AttemptRepository implements IAttemptRepository {
  /** Injectable for tests; production always uses the service-role client. */
  constructor(private readonly db: () => SupabaseClient = getSupabaseAdmin) {}

  async create(state: AttemptState): Promise<void> {
    const meta = state as StoredAttemptState;
    const basePayload = {
      id: state.id,
      student_id: state.studentId,
      status: state.status,
      questions: state.questions,
      question_count: state.questions.length,
      started_at: state.startedAt.toISOString(),
      expires_at: state.expiresAt?.toISOString() ?? null,
      draft_answers: state.draftAnswers,
    };
    const fullPayload = {
      ...basePayload,
      subject_id: meta.subjectId ?? null,
      chapter_id: meta.chapterId ?? null,
      midterm_id: meta.midtermId ?? null,
      assignment_id: meta.assignmentId ?? null,
      pending_review_count: 0,
    };
    const insert = (payload: object) => this.db().from('attempts').insert(payload);

    let error: PostgrestError | null;
    if (attemptMetaColumnsAvailable === false) {
      ({ error } = await insert(basePayload));
    } else {
      ({ error } = await insert(fullPayload));
      if (isMissingAttemptColumn(error)) {
        attemptMetaColumnsAvailable = false;
        ({ error } = await insert(basePayload));
      } else if (!error) {
        attemptMetaColumnsAvailable = true;
      }
    }

    try {
      failOnDbError(error, 'Could not create the attempt.');
    } catch (cause) {
      // The partial unique index on live attempts is the final guard against
      // two concurrent starts; map its 23505 to the same conflict as the
      // pre-check so the client never sees a generic database 500.
      if (hasDatabaseCode(cause, '23505')) {
        throw new ConflictError(
          'You already have an attempt in progress. Resume it before starting another.',
        );
      }
      throw cause;
    }
  }

  async findById(id: string): Promise<AttemptState | null> {
    const data = await readAttemptRow(
      (columns) =>
        this.db()
          .from('attempts')
          .select(columns)
          .eq('id', id)
          .maybeSingle<AttemptRow>(),
      'Could not load the attempt.',
    );
    return data ? toState(data) : null;
  }

  async findActiveByStudent(studentId: string): Promise<AttemptState | null> {
    const data = await readAttemptRow(
      (columns) =>
        this.db()
          .from('attempts')
          .select(columns)
          .eq('student_id', studentId)
          .eq('status', 'in_progress')
          .is('voided_at', null)
          .order('started_at', { ascending: false })
          .limit(1)
          .maybeSingle<AttemptRow>(),
      'Could not load the active attempt.',
    );
    return data ? toState(data) : null;
  }

  async saveProgress(input: SaveProgressInput): Promise<void> {
    const writeDraft = (useRevisionColumn: boolean) => {
      const savedAt = input.savedAt.toISOString();
      // Keep the revision monotonic on every save, not only etag-bearing ones,
      // so a client's savedAt stays usable as a precondition.
      const payload = useRevisionColumn
        ? { draft_answers: input.answers, updated_at: savedAt }
        : { draft_answers: input.answers };
      let query = this.db()
        .from('attempts')
        .update(payload)
        .eq('id', input.attemptId)
        .eq('student_id', input.studentId)
        .eq('status', 'in_progress')
        .is('voided_at', null);

      // Draft compare-and-set: the caller's read must still be the current
      // draft, otherwise a newer autosave must win. PostgREST needs a JSON
      // literal for a jsonb filter; the shared serializer keeps written and
      // MCQ drafts (and undefined/null fields) in the exact same shape as the
      // update payload.
      if (input.expectedAnswers !== undefined) {
        query = query.eq('draft_answers', serializeDraftAnswers(input.expectedAnswers));
      }
      // The row's revision must still be the one the client last saw: every
      // save writes its own `savedAt`, so equality rejects a stale etag while
      // a `>` guard would reject every valid save. Without the revision
      // column the draft compare-and-set alone guards concurrent autosaves.
      if (useRevisionColumn && input.expectedSavedAt) {
        if (!Number.isFinite(input.expectedSavedAt.getTime())) {
          throw new BadRequestError('savedAt must be a valid ISO timestamp.');
        }
        query = query.eq('updated_at', input.expectedSavedAt.toISOString());
      }
      return query.select('id').maybeSingle<{ id: string }>();
    };

    const useRevisionColumn = attemptsRevisionColumnAvailable !== false;
    let result = await writeDraft(useRevisionColumn);
    if (useRevisionColumn && result.error && shouldRetryDraftWithoutRevision(result.error)) {
      // Only a confirmed missing column is cached; a generic 400 may be
      // transient, so keep probing the revision on later saves.
      if (isMissingRevisionColumn(result.error)) attemptsRevisionColumnAvailable = false;
      result = await writeDraft(false);
    } else if (!result.error) {
      attemptsRevisionColumnAvailable = true;
    }

    failOnDbError(result.error, 'Could not save your progress.');
    if (!result.data) {
      throw new ConflictError('Your draft has changed. Reload the attempt before saving again.');
    }
  }

  async extend(input: {
    attemptId: string;
    expiresAt: Date;
    extendedSeconds: number;
  }): Promise<AttemptSummary | null> {
    const data = await readAttemptRow(
      (columns) =>
        this.db()
          .from('attempts')
          .update({
            expires_at: input.expiresAt.toISOString(),
            extended_seconds: input.extendedSeconds,
          })
          .eq('id', input.attemptId)
          .eq('status', 'in_progress')
          .is('voided_at', null)
          .select(columns)
          .maybeSingle<AttemptRow>(),
      'Could not extend the attempt.',
    );
    return data ? toSummary(data) : null;
  }

  async markVoided(input: MarkVoidedInput): Promise<AttemptSummary | null> {
    const data = await readAttemptRow(
      (columns) => {
        let query = this.db()
          .from('attempts')
          .update({
            voided_at: input.voidedAt.toISOString(),
            void_reason: input.reason,
          })
          .eq('id', input.attemptId)
          // Never overwrite an existing reason, even after a stale read.
          .is('voided_at', null);
        if (input.onlyInProgress) {
          // Abandon/expiry must not void an attempt that a concurrent submit graded.
          query = query.eq('status', 'in_progress');
        }
        return query.select(columns).maybeSingle<AttemptRow>();
      },
      'Could not void the attempt.',
    );
    return data ? toSummary(data) : null;
  }

  async saveSubmission(input: SaveSubmissionInput): Promise<void> {
    const { error } = await this.db().rpc('submit_attempt', {
      p_attempt_id: input.attemptId,
      p_student_id: input.studentId,
      p_submitted_at: input.submittedAt.toISOString(),
      p_correct: input.grade.correctCount,
      p_wrong: input.grade.wrongCount,
      p_unanswered: input.grade.unansweredCount,
      p_score: input.grade.score,
      p_percentage: input.grade.percentage,
      p_duration: input.grade.durationSeconds,
      p_responses: toAttemptResponseRows(input.grade.responses, {
        subjectId: input.subjectId,
        midtermId: input.midtermId,
      }),
      p_pending_review: input.grade.pendingReviewCount ?? 0,
    });
    if (error?.message.includes('ATTEMPT_NOT_SUBMITTABLE')) {
      throw new ConflictError('This attempt has already been submitted.');
    }
    failOnDbError(error, 'Could not save the attempt result.');
  }

  async countSubmitted(studentId: string): Promise<number> {
    const { count, error } = await this.db()
      .from('attempts')
      .select('id', { count: 'exact', head: true })
      .eq('student_id', studentId)
      .eq('status', 'submitted')
      .is('voided_at', null);

    failOnDbError(error, 'Could not count attempts.');
    return count ?? 0;
  }

  async listByStudent(studentId: string): Promise<AttemptSummary[]> {
    const rows = await fetchAllPages<AttemptRow>(async (offset, limit) =>
      readAttemptRows(
        (columns) =>
          this.db()
            .from('attempts')
            .select(columns)
            .eq('student_id', studentId)
            .order('started_at', { ascending: false })
            .range(offset, offset + limit - 1)
            .returns<AttemptRow[]>(),
        'Could not load attempts.',
      ),
    );
    return rows.map(toSummary);
  }

  async listAll(): Promise<AttemptSummary[]> {
    const rows = await fetchAllPages<AttemptRow>(async (offset, limit) =>
      readAttemptRows(
        (columns) =>
          this.db()
            .from('attempts')
            .select(columns)
            .order('started_at', { ascending: false })
            .range(offset, offset + limit - 1)
            .returns<AttemptRow[]>(),
        'Could not load attempts.',
      ),
    );
    return rows.map(toSummary);
  }

  async findSummary(id: string): Promise<AttemptSummary | null> {
    const data = await readAttemptRow(
      (columns) =>
        this.db()
          .from('attempts')
          .select(columns)
          .eq('id', id)
          .maybeSingle<AttemptRow>(),
      'Could not load the attempt.',
    );
    return data ? toSummary(data) : null;
  }

  async findResponses(attemptId: string): Promise<GradedResponse[]> {
    const rows = await readResponseRows(attemptId, 'Could not load attempt responses.', this.db);
    return rows.map(toGradedResponse);
  }

  async updateResponseReview(input: {
    attemptId: string;
    questionId: string;
    awardedMarks: number;
    feedback: string | null;
  }): Promise<GradedResponse | null> {
    // Only a submitted, non-voided attempt can be reviewed. The attempt's
    // student id is then used as an owner guard on the response update.
    const attempt = await readAttemptRow(
      (columns) =>
        this.db()
          .from('attempts')
          .select(columns)
          .eq('id', input.attemptId)
          .maybeSingle<AttemptRow>(),
      'Could not load the attempt.',
    );
    if (!attempt || attempt.status !== 'submitted' || attempt.voided_at) return null;

    const { data, error } = await this.db()
      .from('attempt_responses')
      .update({
        grading_status: 'graded',
        awarded_marks: input.awardedMarks,
        feedback: input.feedback,
        is_correct: input.awardedMarks >= 50,
      })
      .eq('attempt_id', input.attemptId)
      .eq('student_id', attempt.student_id)
      .eq('question_id', input.questionId)
      // A response can only be decided once.
      .eq('grading_status', 'pending_review')
      .select('question_id')
      .maybeSingle<{ question_id: string }>();

    failOnDbError(error, 'Could not save the review.');
    if (!data) return null;

    const responses = await readResponseRows(
      input.attemptId,
      'Could not load attempt responses.',
      this.db,
    );
    return responses.find((row) => row.question_id === input.questionId)
      ? toGradedResponse(responses.find((row) => row.question_id === input.questionId)!)
      : null;
  }

  async updateReviewSummary(input: {
    attemptId: string;
    correctCount: number;
    wrongCount: number;
    unansweredCount: number;
    score: number;
    percentage: number;
    pendingReviewCount: number;
  }): Promise<AttemptSummary | null> {
    const basePayload = {
      correct_count: input.correctCount,
      wrong_count: input.wrongCount,
      unanswered_count: input.unansweredCount,
      score: input.score,
      percentage: input.percentage,
    };
    // The review counter arrived with migration 0018; fall back to the
    // original columns when the database has not been upgraded yet.
    const fullPayload = {
      ...basePayload,
      pending_review_count: input.pendingReviewCount,
    };
    const data = await readAttemptRow(
      (columns) =>
        this.db()
          .from('attempts')
          .update(columns === BASE_ATTEMPT_COLUMNS ? basePayload : fullPayload)
          // A stale review must never rewrite totals on a live or voided paper.
          .eq('id', input.attemptId)
          .eq('status', 'submitted')
          .is('voided_at', null)
          .select(columns)
          .maybeSingle<AttemptRow>(),
      'Could not save the review summary.',
    );
    return data ? toSummary(data) : null;
  }
}
