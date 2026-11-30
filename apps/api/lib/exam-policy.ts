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
  // 0 means "one minute per question"; an explicit env override still wins.
  durationMinutes: Math.max(0, Math.min(300, integer(process.env.EXAM_DURATION_MINUTES, 0))),
  maxAttempts: Math.max(1, Math.min(20, integer(process.env.EXAM_MAX_ATTEMPTS, 3))),
  passPercentage: Math.max(1, Math.min(100, integer(process.env.EXAM_PASS_PERCENTAGE, 50))),
  lateGraceSeconds: Math.max(0, Math.min(600, integer(process.env.EXAM_LATE_GRACE_SECONDS, 60))),
};
