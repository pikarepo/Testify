import type {
  AttemptQuestionSnapshot,
  AttemptState,
  AttemptStatus,
  GradedResponse,
  SubmittedAnswer,
} from 'app-domain';
import type { Id } from 'app-shared';

/** Lightweight attempt metadata kept alongside the domain state. */
export interface AttemptScopeMeta {
  subjectId?: Id | null;
  chapterId?: Id | null;
  midtermId?: Id | null;
  assignmentId?: Id | null;
}

export type StoredAttemptState = AttemptState & AttemptScopeMeta;

export interface AttemptRow {
  id: Id;
  student_id: string;
  status: AttemptStatus;
  questions: AttemptQuestionSnapshot[];
  question_count: number;
  correct_count: number;
  wrong_count: number;
  unanswered_count: number;
  percentage: number | string;
  duration_seconds: number;
  started_at: Date | string;
  submitted_at: Date | string | null;
  expires_at: Date | string | null;
  draft_answers: SubmittedAnswer[];
  current_index: number;
  voided_at: Date | string | null;
  void_reason: string | null;
  extended_seconds: number;
  midterm_id: string | null;
  assignment_id: string | null;
  subject_id: string | null;
  chapter_id: string | null;
  pending_review_count: number;
}

export interface ResponseRow {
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
  question_kind: string | null;
  answer_text: string | null;
  grading_status: string | null;
  awarded_marks: number | string | null;
  feedback: string | null;
  expected_answer: string | null;
  subject_id: string | null;
  midterm_id: string | null;
}

export const ATTEMPT_COLUMNS = [
  'id',
  'student_id',
  'status',
  'questions',
  'question_count',
  'correct_count',
  'wrong_count',
  'unanswered_count',
  'percentage',
  'duration_seconds',
  'started_at',
  'submitted_at',
  'expires_at',
  'draft_answers',
  'current_index',
  'voided_at',
  'void_reason',
  'extended_seconds',
  'subject_id',
  'chapter_id',
  'midterm_id',
  'assignment_id',
  'pending_review_count',
].join(', ');

export const RESPONSE_COLUMNS = [
  'question_id',
  'category_id',
  'concept',
  'difficulty',
  'prompt',
  'options',
  'selected_option',
  'correct_option',
  'is_correct',
  'time_spent_seconds',
  'position',
  'question_kind',
  'answer_text',
  'grading_status',
  'awarded_marks',
  'feedback',
  'expected_answer',
  'subject_id',
  'midterm_id',
].join(', ');

export interface SaveProgressInput {
  attemptId: Id;
  studentId: Id;
  answers: SubmittedAnswer[];
  savedAt: Date;
  /** Saved question position; null/undefined leaves the stored position untouched. */
  currentIndex?: number | null;
  expectedAnswers?: SubmittedAnswer[];
  expectedSavedAt?: Date;
}

export interface MarkVoidedInput {
  attemptId: Id;
  voidedAt: Date;
  reason: string | null;
  onlyInProgress?: boolean;
}

export interface ResponseContext {
  subjectId?: Id | null;
  midtermId?: Id | null;
}
