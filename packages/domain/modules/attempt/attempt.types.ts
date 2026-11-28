import type { Difficulty, QuestionType } from '../quiz/quiz.types';

export type AttemptStatus = 'in_progress' | 'submitted';

/** Rules that make a graded test comparable across the class. */
export interface ExamPolicy {
  durationMinutes: number;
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
  prompt: string;
  options: string[];
  correctOption: number;
  imageUrl?: string | null;
  attachmentUrl?: string | null;
  attachmentTitle?: string | null;
}

export interface SubmittedAnswer {
  questionId: string;
  selectedOption: number | null;
  timeSpentSeconds: number;
}

export interface GradedResponse {
  position: number;
  questionId: string;
  categoryId: string;
  concept: string;
  difficulty: Difficulty;
  prompt: string;
  options: string[];
  selectedOption: number | null;
  correctOption: number;
  isCorrect: boolean;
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

export interface AttemptGrade {
  total: number;
  correctCount: number;
  wrongCount: number;
  unansweredCount: number;
  score: number;
  percentage: number;
  durationSeconds: number;
  concepts: ConceptResult[];
  difficulties: DifficultyResult[];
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
  startedAt: string;
  submittedAt: string | null;
  durationSeconds: number;
  expiresAt?: string | null;
  voidedAt?: string | null;
  voidReason?: string | null;
  extendedSeconds?: number;
}
