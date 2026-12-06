import type { AttemptGrade, SubmittedAnswer } from 'app-domain';

/**
 * Boundary around the PostgreSQL `submit_attempt` function. Grading and result
 * persistence stay in SQL; TypeScript only forwards an already-graded payload.
 */
export interface AttemptSubmission {
  submit(input: {
    attemptId: string;
    studentId: string;
    grade: AttemptGrade;
    submittedAt: Date;
    subjectId?: string | null;
    midtermId?: string | null;
  }): Promise<void>;
}

export type { SubmittedAnswer };
