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
  /**
   * Optional read-side page for the admin ledger. Filters, ordering, counting
   * and paging run in the database. Repositories without it fall back to
   * `listAll()` plus in-memory paging in the application service.
   */
  listPage?(query: {
    studentId?: Id;
    status?: AttemptSummary['status'];
    includeVoided: boolean;
    limit: number;
    offset: number;
  }): Promise<{ items: AttemptSummary[]; total: number }>;
  /** Optional head-count optimisation; fall back to listByStudent when absent. */
  countSubmitted?(studentId: Id): Promise<number>;
  /** Permanent admin delete; responses cascade and the attempt disappears. */
  delete?(attemptId: Id): Promise<boolean>;
}
