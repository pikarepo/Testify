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
    failOnDbError(error, 'Could not create the attempt.');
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

  async saveProgress(input: {
    attemptId: string;
    studentId: string;
    answers: SubmittedAnswer[];
    savedAt: Date;
  }): Promise<void> {
    const { data, error } = await getSupabaseAdmin()
      .from('attempts')
      .update({ draft_answers: input.answers })
      .eq('id', input.attemptId)
      .eq('student_id', input.studentId)
      .eq('status', 'in_progress')
      .is('voided_at', null)
      .select('id')
      .maybeSingle<{ id: string }>();

    failOnDbError(error, 'Could not save your progress.');
    if (!data) throw new ConflictError('This attempt is no longer open for answers.');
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

  async markVoided(input: {
    attemptId: string;
    voidedAt: Date;
    reason: string | null;
  }): Promise<AttemptSummary | null> {
    const { data, error } = await getSupabaseAdmin()
      .from('attempts')
      .update({
        voided_at: input.voidedAt.toISOString(),
        void_reason: input.reason,
      })
      .eq('id', input.attemptId)
      .select(ATTEMPT_COLUMNS)
      .maybeSingle<AttemptRow>();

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
