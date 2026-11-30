/**
 * Canonical literal sets for the catalog and grading taxonomy.
 *
 * These tuples are the single source of truth for both the Zod request DTOs
 * and the domain constants. Keep them here so the two packages cannot drift.
 */

export const QUESTION_KINDS = ['mcq', 'short_answer', 'long_answer'] as const;
export type QuestionKind = (typeof QUESTION_KINDS)[number];

export const QUESTION_TYPES = [
  'conceptual',
  'scenario',
  'application',
  'analytical',
  'direct',
] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];

export const DIFFICULTY_LEVELS = ['easy', 'moderate', 'difficult'] as const;
export type DifficultyLevel = (typeof DIFFICULTY_LEVELS)[number];

export const DIFFICULTY_MODES = ['easy', 'moderate', 'difficult', 'mixed'] as const;
export type DifficultyMode = (typeof DIFFICULTY_MODES)[number];

export const GRADING_STATUSES = ['graded', 'pending_review'] as const;
export type GradingStatus = (typeof GRADING_STATUSES)[number];
