import type { AttemptGrade, SubmittedAnswer } from 'app-domain';
import type { Id } from 'app-shared';

/**
 * Boundary around the PostgreSQL `submit_attempt` function. Grading and result
 * persistence stay in SQL; TypeScript only forwards an already-graded payload.
 */
export interface AttemptSubmission {
  submit(input: {
    attemptId: Id;
    studentId: Id;
    grade: AttemptGrade;
    submittedAt: Date;
    subjectId?: Id | null;
    midtermId?: Id | null;
  }): Promise<void>;
}

export type { SubmittedAnswer };
