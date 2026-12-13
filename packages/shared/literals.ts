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

export const ASSIGNMENT_TYPES = ['quiz', 'file_assignment'] as const;
export type AssignmentType = (typeof ASSIGNMENT_TYPES)[number];

export const GAP_LEVELS = ['critical', 'weak', 'developing', 'solid', 'strong'] as const;
export type GapLevel = (typeof GAP_LEVELS)[number];

export const CHAPTER_CONTENT_KINDS = ['pdf', 'image', 'link', 'note', 'zip'] as const;
export type ChapterContentKind = (typeof CHAPTER_CONTENT_KINDS)[number];

export const PAPER_SUBMISSION_STATUSES = ['draft', 'submitted'] as const;
export type PaperSubmissionStatus = (typeof PAPER_SUBMISSION_STATUSES)[number];

export const CONTENT_LINK_KINDS = ['link', 'note'] as const;
export type ContentLinkKind = (typeof CONTENT_LINK_KINDS)[number];

export const ROLES = ['student', 'admin'] as const;
export type Role = (typeof ROLES)[number];

export const ATTEMPT_STATUSES = ['in_progress', 'submitted'] as const;
export type AttemptStatus = (typeof ATTEMPT_STATUSES)[number];
