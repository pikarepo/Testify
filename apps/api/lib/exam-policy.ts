import type { ExamPolicy } from 'app-domain';

function integer(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : fallback;
}

/**
 * A single graded test policy for the whole class. Changing these values only
 * affects attempts started afterwards; existing attempts keep their `expires_at`.
 */
export const examPolicy: ExamPolicy = {
  // 0 means "one minute per question". The graded deadline is computed per
  // attempt from the question count (gradedTestDurationMinutes) and is
  // deliberately not configurable, so no env value can impose a flat limit
  // like 45 minutes on a 100-question test.
  durationMinutes: 0,
  maxAttempts: Math.max(1, Math.min(20, integer(process.env.EXAM_MAX_ATTEMPTS, 3))),
  passPercentage: Math.max(1, Math.min(100, integer(process.env.EXAM_PASS_PERCENTAGE, 50))),
  lateGraceSeconds: Math.max(0, Math.min(600, integer(process.env.EXAM_LATE_GRACE_SECONDS, 60))),
};

/**
 * Deadline for a graded test, in minutes: one minute per question, so 100
 * MCQs get 100 minutes. Computed from the attempt's own question count, never
 * from configuration, so every test keeps the same rule.
 */
export function gradedTestDurationMinutes(questionCount: number): number {
  return Math.max(1, Math.trunc(questionCount) || 1);
}
