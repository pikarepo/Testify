import { ConflictError } from 'app-domain';
import type {
  AttemptGrade,
  AttemptQuestionSnapshot,
  AttemptState,
  AttemptStatus,
  AttemptSummary,
  Difficulty,
  GradedResponse,
  IAttemptRepository,
  SubmittedAnswer,
} from 'app-domain';
import { fetchAllPages } from '../../../lib/pagination';
import { failOnDbError } from '../../../lib/supabase-errors';
import { getSupabaseAdmin } from '../../../lib/supabase';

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
}

interface ResponseRow {
  question_id: string;
  category_id: string;
  concept: string;
  difficulty: Difficulty;
  prompt: string;
  options: string[];
  selected_option: number | null;
  correct_option: number;
  is_correct: boolean;
  time_spent_seconds: number;
  position: number;
}

const ATTEMPT_COLUMNS =
  'id, student_id, status, questions, question_count, correct_count, wrong_count, unanswered_count, percentage, duration_seconds, started_at, submitted_at, expires_at, draft_answers, voided_at, void_reason, extended_seconds';

/** Guard fields accepted by the concrete repository in addition to the domain port. */
interface SaveProgressInput {
  attemptId: string;
  studentId: string;
  answers: SubmittedAnswer[];
  savedAt: Date;
  expectedAnswers?: SubmittedAnswer[];
  expectedSavedAt?: Date;
}

interface MarkVoidedInput {
  attemptId: string;
  voidedAt: Date;
  reason: string | null;
  onlyInProgress?: boolean;
}

function hasDatabaseCode(error: unknown, code: string): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const candidate = error as { databaseCode?: unknown; code?: unknown };
  return candidate.databaseCode === code || candidate.code === code;
}

function isMissingRevisionColumn(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return (
    error.code === '42703' ||
    error.code === 'PGRST204' ||
    (typeof error.message === 'string' && error.message.includes('updated_at'))
  );
}

/**
 * Attempts predate a revision column. Remember the probe result so autosaves do
 * not keep paying for a failed update once the schema is known to lack it.
 */
let attemptsRevisionColumnAvailable: boolean | null = null;

/**
 * The submit_attempt SQL function reads these fields from JSON with
 * jsonb_to_recordset, so the payload must use the database's snake_case names.
 */
export function toAttemptResponseRows(responses: GradedResponse[]) {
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
  };
}

export class AttemptRepository implements IAttemptRepository {
  async create(state: AttemptState): Promise<void> {
    const { error } = await getSupabaseAdmin().from('attempts').insert({
      id: state.id,
      student_id: state.studentId,
      status: state.status,
      questions: state.questions,
      question_count: state.questions.length,
      started_at: state.startedAt.toISOString(),
      expires_at: state.expiresAt?.toISOString() ?? null,
      draft_answers: state.draftAnswers,
    });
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
    const { data, error } = await getSupabaseAdmin()
      .from('attempts')
      .select(ATTEMPT_COLUMNS)
      .eq('id', id)
      .maybeSingle<AttemptRow>();

    failOnDbError(error, 'Could not load the attempt.');
    return data ? this.toState(data) : null;
  }

  async findActiveByStudent(studentId: string): Promise<AttemptState | null> {
    const { data, error } = await getSupabaseAdmin()
      .from('attempts')
      .select(ATTEMPT_COLUMNS)
      .eq('student_id', studentId)
      .eq('status', 'in_progress')
      .is('voided_at', null)
      .order('started_at', { ascending: false })
      .limit(1)
      .maybeSingle<AttemptRow>();

    failOnDbError(error, 'Could not load the active attempt.');
    return data ? this.toState(data) : null;
  }

  async saveProgress(input: SaveProgressInput): Promise<void> {
    const writeDraft = (useRevisionColumn: boolean) => {
      const savedAt = input.savedAt.toISOString();
      // Keep the revision monotonic on every save, not only etag-bearing ones,
      // so a client's savedAt stays usable as a precondition.
      const payload = useRevisionColumn
        ? { draft_answers: input.answers, updated_at: savedAt }
        : { draft_answers: input.answers };
      let query = getSupabaseAdmin()
        .from('attempts')
        .update(payload)
        .eq('id', input.attemptId)
        .eq('student_id', input.studentId)
        .eq('status', 'in_progress')
        .is('voided_at', null);

      // Draft compare-and-set: the caller's read must still be the current
      // draft, otherwise a newer autosave must win.
      if (input.expectedAnswers) {
        query = query.eq('draft_answers', input.expectedAnswers);
      }
      // When the client supplies an etag, also require a strictly newer
      // revision. Limitation: attempts may not have `updated_at` yet; the
      // compare-and-set alone still guards concurrent autosaves.
      if (useRevisionColumn && input.expectedSavedAt) {
        query = query.gt('updated_at', input.expectedSavedAt.toISOString());
      }
      return query.select('id').maybeSingle<{ id: string }>();
    };

    const useRevisionColumn = attemptsRevisionColumnAvailable !== false;
    let { data, error } = await writeDraft(useRevisionColumn);
    if (useRevisionColumn && isMissingRevisionColumn(error)) {
      attemptsRevisionColumnAvailable = false;
      ({ data, error } = await writeDraft(false));
    } else if (!error) {
      attemptsRevisionColumnAvailable = true;
    }

    failOnDbError(error, 'Could not save your progress.');
    if (!data) {
      throw new ConflictError('Your draft has changed. Reload the attempt before saving again.');
    }
  }

  async extend(input: {
    attemptId: string;
    expiresAt: Date;
    extendedSeconds: number;
  }): Promise<AttemptSummary | null> {
    const { data, error } = await getSupabaseAdmin()
      .from('attempts')
      .update({
        expires_at: input.expiresAt.toISOString(),
        extended_seconds: input.extendedSeconds,
      })
      .eq('id', input.attemptId)
      .eq('status', 'in_progress')
      .is('voided_at', null)
      .select(ATTEMPT_COLUMNS)
      .maybeSingle<AttemptRow>();

    failOnDbError(error, 'Could not extend the attempt.');
    return data ? toSummary(data) : null;
  }

  async markVoided(input: MarkVoidedInput): Promise<AttemptSummary | null> {
    let query = getSupabaseAdmin()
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

    const { data, error } = await query.select(ATTEMPT_COLUMNS).maybeSingle<AttemptRow>();

    failOnDbError(error, 'Could not void the attempt.');
    return data ? toSummary(data) : null;
  }

  private toState(row: AttemptRow): AttemptState {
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
    };
  }

  async saveSubmission(input: {
    attemptId: string;
    studentId: string;
    grade: AttemptGrade;
    submittedAt: Date;
  }): Promise<void> {
    const { error } = await getSupabaseAdmin().rpc('submit_attempt', {
      p_attempt_id: input.attemptId,
      p_student_id: input.studentId,
      p_submitted_at: input.submittedAt.toISOString(),
      p_correct: input.grade.correctCount,
      p_wrong: input.grade.wrongCount,
      p_unanswered: input.grade.unansweredCount,
      p_score: input.grade.score,
      p_percentage: input.grade.percentage,
      p_duration: input.grade.durationSeconds,
      p_responses: toAttemptResponseRows(input.grade.responses),
    });
    if (error?.message.includes('ATTEMPT_NOT_SUBMITTABLE')) {
      throw new ConflictError('This attempt has already been submitted.');
    }
    failOnDbError(error, 'Could not save the attempt result.');
  }

  async countSubmitted(studentId: string): Promise<number> {
    const { count, error } = await getSupabaseAdmin()
      .from('attempts')
      .select('id', { count: 'exact', head: true })
      .eq('student_id', studentId)
      .eq('status', 'submitted')
      .is('voided_at', null);

    failOnDbError(error, 'Could not count attempts.');
    return count ?? 0;
  }

  async listByStudent(studentId: string): Promise<AttemptSummary[]> {
    const rows = await fetchAllPages<AttemptRow>(async (offset, limit) => {
      const { data, error } = await getSupabaseAdmin()
        .from('attempts')
        .select(ATTEMPT_COLUMNS)
        .eq('student_id', studentId)
        .order('started_at', { ascending: false })
        .range(offset, offset + limit - 1)
        .returns<AttemptRow[]>();
      failOnDbError(error, 'Could not load attempts.');
      return data ?? [];
    });
    return rows.map(toSummary);
  }

  async listAll(): Promise<AttemptSummary[]> {
    const rows = await fetchAllPages<AttemptRow>(async (offset, limit) => {
      const { data, error } = await getSupabaseAdmin()
        .from('attempts')
        .select(ATTEMPT_COLUMNS)
        .order('started_at', { ascending: false })
        .range(offset, offset + limit - 1)
        .returns<AttemptRow[]>();
      failOnDbError(error, 'Could not load attempts.');
      return data ?? [];
    });
    return rows.map(toSummary);
  }

  async findSummary(id: string): Promise<AttemptSummary | null> {
    const { data, error } = await getSupabaseAdmin()
      .from('attempts')
      .select(ATTEMPT_COLUMNS)
      .eq('id', id)
      .maybeSingle<AttemptRow>();

    failOnDbError(error, 'Could not load the attempt.');
    return data ? toSummary(data) : null;
  }

  async findResponses(attemptId: string): Promise<GradedResponse[]> {
    const { data, error } = await getSupabaseAdmin()
      .from('attempt_responses')
      .select(
        'question_id, category_id, concept, difficulty, prompt, options, selected_option, correct_option, is_correct, time_spent_seconds, position',
      )
      .eq('attempt_id', attemptId)
      .order('position', { ascending: true })
      .returns<ResponseRow[]>();

    failOnDbError(error, 'Could not load attempt responses.');
    return (data ?? []).map((row) => ({
      position: row.position,
      questionId: row.question_id,
      categoryId: row.category_id,
      concept: row.concept,
      difficulty: row.difficulty,
      prompt: row.prompt,
      options: row.options,
      selectedOption: row.selected_option,
      correctOption: row.correct_option,
      isCorrect: row.is_correct,
      timeSpentSeconds: row.time_spent_seconds,
    }));
  }
}
