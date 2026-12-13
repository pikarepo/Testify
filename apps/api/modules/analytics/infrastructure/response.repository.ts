import type { Difficulty, IResponseRepository, QuestionKind, ResponseFact } from 'app-domain';
import { normalizeQuestionKind } from 'app-domain';
import type { Id } from 'app-shared';
import { query } from '../../../lib/db';

interface ResponseFactRow {
  attempt_id: string;
  student_id: string;
  question_id: string;
  category_id: string;
  concept: string;
  difficulty: Difficulty;
  is_correct: boolean;
  time_spent_seconds: number;
  submitted_at: Date | string;
  question_kind?: QuestionKind | null;
  subject_id?: string | null;
  midterm_id?: string | null;
  grading_status?: 'graded' | 'pending_review' | null;
  awarded_marks?: number | string | null;
  expected_answer?: string | null;
}

const COLUMNS = [
  'attempt_id',
  'student_id',
  'question_id',
  'category_id',
  'concept',
  'difficulty',
  'is_correct',
  'time_spent_seconds',
  'submitted_at',
  'question_kind',
  'subject_id',
  'midterm_id',
  'grading_status',
  'awarded_marks',
  'expected_answer',
].join(', ');

/** `expectedAnswer` is stored on responses since migration 0018. */
type MappedResponseFact = ResponseFact & { expectedAnswer?: string | null };

function toFact(row: ResponseFactRow): MappedResponseFact {
  const awardedMarks =
    row.awarded_marks === null || row.awarded_marks === undefined
      ? undefined
      : Number(row.awarded_marks);
  return {
    attemptId: row.attempt_id,
    studentId: row.student_id,
    questionId: row.question_id,
    categoryId: row.category_id,
    concept: row.concept,
    difficulty: row.difficulty,
    isCorrect: row.is_correct,
    timeSpentSeconds: row.time_spent_seconds,
    submittedAt: new Date(row.submitted_at).toISOString(),
    questionKind: row.question_kind ? normalizeQuestionKind(row.question_kind) : undefined,
    subjectId: row.subject_id ?? null,
    midtermId: row.midterm_id ?? null,
    gradingStatus: row.grading_status ?? undefined,
    awardedMarks: Number.isFinite(awardedMarks) ? awardedMarks : undefined,
    expectedAnswer: row.expected_answer ?? undefined,
  };
}

export class ResponseRepository implements IResponseRepository {
  async listByStudent(studentId: Id): Promise<ResponseFact[]> {
    const rows = await query<ResponseFactRow>(
      `select ${COLUMNS} from public.attempt_responses
       where student_id = $1
       order by submitted_at desc`,
      [studentId],
      'Could not load student responses.',
    );
    return rows.map(toFact);
  }

  async listAll(): Promise<ResponseFact[]> {
    const rows = await query<ResponseFactRow>(
      `select ${COLUMNS} from public.attempt_responses order by submitted_at desc`,
      [],
      'Could not load responses.',
    );
    return rows.map(toFact);
  }
}
