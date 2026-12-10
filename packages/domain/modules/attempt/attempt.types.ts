import type { GradingStatus } from 'app-shared/catalog/literals';

import type { Difficulty, QuestionKind, QuestionType } from '../quiz/quiz.types';

export type AttemptStatus = 'in_progress' | 'submitted';

/** Rules that make a graded test comparable across the class. */
export interface ExamPolicy {
  durationMinutes: number;
  /** Seconds allowed per question; total = this × count (never a flat total). */
  secondsPerQuestion?: number;
  maxAttempts: number;
  passPercentage: number;
  lateGraceSeconds: number;
}

export interface AttemptQuestionSnapshot {
  questionId: string;
  categoryId: string;
  subjectId?: string;
  chapterId?: string;
  topicId?: string;
  concept: string;
  difficulty: Difficulty;
  /** Optional because attempts created before resume support have no type. */
  type?: QuestionType;
  /** Answer format; older snapshots omit it and are normalised to `mcq`. */
  questionKind: QuestionKind;
  /** Reference answer for auto-grading short answers (`|` separates alternatives). */
  expectedAnswer?: string | null;
  /** Guidance shown to a reviewer for written answers. */
  answerHint?: string | null;
  prompt: string;
  options: string[];
  /** -1 for written questions that have no selectable correct option. */
  correctOption: number;
  imageUrl?: string | null;
  attachmentUrl?: string | null;
  attachmentTitle?: string | null;
}

export interface SubmittedAnswer {
  questionId: string;
  selectedOption: number | null;
  timeSpentSeconds: number;
  /** Written response for short/long answer questions. */
  answerText?: string | null;
}

export interface GradedResponse {
  position: number;
  questionId: string;
  categoryId: string;
  concept: string;
  difficulty: Difficulty;
  /** Conceptual style; optional because older snapshots/rows have none. */
  type?: QuestionType;
  questionKind: QuestionKind;
  prompt: string;
  options: string[];
  selectedOption: number | null;
  correctOption: number;
  answerText: string | null;
  isCorrect: boolean;
  gradingStatus: GradingStatus;
  awardedMarks: number;
  feedback: string | null;
  expectedAnswer: string | null;
  timeSpentSeconds: number;
}

export interface ConceptResult {
  categoryId: string;
  concept: string;
  total: number;
  correct: number;
  percentage: number;
}

export interface DifficultyResult {
  difficulty: Difficulty;
  total: number;
  correct: number;
  percentage: number;
}

export interface QuestionKindResult {
  questionKind: QuestionKind;
  /** Graded responses only; pending reviews are reported separately. */
  total: number;
  correct: number;
  pending: number;
  percentage: number;
}

export interface AttemptGrade {
  total: number;
  correctCount: number;
  wrongCount: number;
  unansweredCount: number;
  /** Written answers awaiting an instructor's decision. */
  pendingReviewCount: number;
  /** Responses that can be scored immediately (`total - pendingReviewCount`). */
  gradedCount: number;
  score: number;
  percentage: number;
  durationSeconds: number;
  concepts: ConceptResult[];
  difficulties: DifficultyResult[];
  byQuestionKind: QuestionKindResult[];
  responses: GradedResponse[];
}

export interface AttemptState {
  id: string;
  studentId: string;
  status: AttemptStatus;
  questions: AttemptQuestionSnapshot[];
  startedAt: Date;
  submittedAt: Date | null;
  expiresAt: Date | null;
  draftAnswers: SubmittedAnswer[];
  voidedAt?: Date | null;
  grade: AttemptGrade | null;
}

export interface AttemptSummary {
  id: string;
  studentId: string;
  status: AttemptStatus;
  questionCount: number;
  correctCount: number;
  wrongCount: number;
  unansweredCount: number;
  percentage: number;
  pendingReviewCount?: number;
  subjectId?: string | null;
  midtermId?: string | null;
  assignmentId?: string | null;
  startedAt: string;
  submittedAt: string | null;
  durationSeconds: number;
  expiresAt?: string | null;
  voidedAt?: string | null;
  voidReason?: string | null;
  extendedSeconds?: number;
}
