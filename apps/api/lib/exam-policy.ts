import type { ExamPolicy } from 'app-domain';
import { getSecuritySettings } from './security-settings';

function integer(value: number | undefined, fallback: number): number {
  return Number.isFinite(value) ? Math.trunc(value as number) : fallback;
}

/**
 * A single graded test policy for the whole class. Changing these values only
 * affects attempts started afterwards; existing attempts keep their `expires_at`.
 *
 * Values come from the admin-managed security settings (DB), not environment
 * variables. `durationMinutes` stays 0 so the deadline is always derived from
 * the attempt's own question count.
 */
export const examPolicy: ExamPolicy = {
  durationMinutes: 0,
  get maxAttempts() {
    return Math.max(
      1,
      Math.min(99, integer(getSecuritySettings().examMaxAttempts, 3)),
    );
  },
  get passPercentage() {
    return Math.max(
      0,
      Math.min(100, integer(getSecuritySettings().examPassPercentage, 50)),
    );
  },
  get lateGraceSeconds() {
    return Math.max(
      0,
      Math.min(300, integer(getSecuritySettings().examLateGraceSeconds, 60)),
    );
  },
};

/**
 * Deadline for a graded test, in minutes: one minute per question, so 100
 * MCQs get 100 minutes. Computed from the attempt's own question count, never
 * from configuration, so every test keeps the same rule.
 */
export function gradedTestDurationMinutes(questionCount: number): number {
  return Math.max(1, Math.trunc(questionCount) || 1);
}