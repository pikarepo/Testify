import type { AttemptSummary, feedbackType, Id, reasonType } from 'app-shared';
import type {
  AttemptGrade,
  AttemptState,
  GradedResponse,
  SubmittedAnswer,
} from '../attempt.aggregate';

/**
 * Admin and history port: void, extend, review, lists.
 * The student write path uses `IQuizAttemptRepository`, the three-method port.
 */
export interface IAttemptRepository {
  create(state: AttemptState): Promise<void>;
  findById(id: Id): Promise<AttemptState | null>;
  findActiveByStudent(studentId: Id): Promise<AttemptState | null>;
  saveProgress(input: {
    attemptId: Id;
    studentId: Id;
    answers: SubmittedAnswer[];
    savedAt: Date;
  }): Promise<void>;
  extend(input: {
    attemptId: Id;
    expiresAt: Date;
    extendedSeconds: number;
  }): Promise<AttemptSummary | null>;
  markVoided(input: {
    attemptId: Id;
    voidedAt: Date;
    reason: reasonType | null;
  }): Promise<AttemptSummary | null>;
  findSummary(id: Id): Promise<AttemptSummary | null>;
  findResponses(attemptId: Id): Promise<GradedResponse[]>;
  updateResponseReview(input: {
    attemptId: Id;
    questionId: Id;
    awardedMarks: number;
    feedback: feedbackType | null;
  }): Promise<GradedResponse | null>;
  /** Optional review-total write; older repositories/DBs may not expose it. */
  updateReviewSummary?(input: {
    attemptId: Id;
    correctCount: number;
    wrongCount: number;
    unansweredCount: number;
    score: number;
    percentage: number;
    pendingReviewCount: number;
  }): Promise<AttemptSummary | null>;
  saveSubmission(input: {
    attemptId: Id;
    studentId: Id;
    grade: AttemptGrade;
    submittedAt: Date;
  }): Promise<void>;
  listByStudent(studentId: Id): Promise<AttemptSummary[]>;
  listAll(): Promise<AttemptSummary[]>;
  /** Optional head-count optimisation; fall back to listByStudent when absent. */
  countSubmitted?(studentId: Id): Promise<number>;
}
