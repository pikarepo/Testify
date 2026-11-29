import type {
  AttemptGrade,
  AttemptState,
  AttemptSummary,
  GradedResponse,
  SubmittedAnswer,
} from '../attempt.types';

export interface IAttemptRepository {
  create(state: AttemptState): Promise<void>;
  findById(id: string): Promise<AttemptState | null>;
  findActiveByStudent(studentId: string): Promise<AttemptState | null>;
  saveProgress(input: {
    attemptId: string;
    studentId: string;
    answers: SubmittedAnswer[];
    savedAt: Date;
  }): Promise<void>;
  extend(input: {
    attemptId: string;
    expiresAt: Date;
    extendedSeconds: number;
  }): Promise<AttemptSummary | null>;
  markVoided(input: {
    attemptId: string;
    voidedAt: Date;
    reason: string | null;
  }): Promise<AttemptSummary | null>;
  findSummary(id: string): Promise<AttemptSummary | null>;
  findResponses(attemptId: string): Promise<GradedResponse[]>;
  saveSubmission(input: {
    attemptId: string;
    studentId: string;
    grade: AttemptGrade;
    submittedAt: Date;
  }): Promise<void>;
  listByStudent(studentId: string): Promise<AttemptSummary[]>;
  listAll(): Promise<AttemptSummary[]>;
  /** Optional head-count optimisation; fall back to listByStudent when absent. */
  countSubmitted?(studentId: string): Promise<number>;
}
