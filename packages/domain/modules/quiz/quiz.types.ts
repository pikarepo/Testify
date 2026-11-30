// Re-exported from the shared literal sets so the DTOs and domain can never
// drift apart. The aliases below keep the long-standing domain API intact.
import {
  DIFFICULTY_LEVELS,
  DIFFICULTY_MODES,
  QUESTION_KINDS,
  QUESTION_TYPES,
} from 'app-shared/catalog/literals';

export { DIFFICULTY_LEVELS, DIFFICULTY_MODES, QUESTION_KINDS, QUESTION_TYPES };

/** Backward-compatible alias for the original export name. */
export const DIFFICULTIES = DIFFICULTY_LEVELS;
export type Difficulty = (typeof DIFFICULTY_LEVELS)[number];

export type DifficultyMode = (typeof DIFFICULTY_MODES)[number];

/** How a question is answered, as opposed to its conceptual `QuestionType` style. */
export type QuestionKind = (typeof QUESTION_KINDS)[number];

export const QUESTION_KIND_LABELS: Record<QuestionKind, string> = {
  mcq: 'MCQs',
  short_answer: 'Short Q/A',
  long_answer: 'Long Q/A',
};

function normalizeToken(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[\s\-/]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export const QUESTION_KIND_ALIASES: Record<string, QuestionKind> = {
  mcq: 'mcq',
  mcqs: 'mcq',
  multiple: 'mcq',
  multiple_choice: 'mcq',
  multiple_choices: 'mcq',
  objective: 'mcq',
  short: 'short_answer',
  shorts: 'short_answer',
  short_answer: 'short_answer',
  short_answers: 'short_answer',
  shortanswer: 'short_answer',
  short_qa: 'short_answer',
  short_q_a: 'short_answer',
  qa: 'short_answer',
  q_a: 'short_answer',
  long: 'long_answer',
  longs: 'long_answer',
  long_answer: 'long_answer',
  long_answers: 'long_answer',
  longanswer: 'long_answer',
  essay: 'long_answer',
};

/**
 * Maps legacy and human-friendly spellings onto the canonical question kind.
 * Unknown or non-string values fall back to `mcq` so old bank rows keep working.
 */
export function normalizeQuestionKind(value: unknown): QuestionKind {
  if (typeof value !== 'string') return 'mcq';
  return QUESTION_KIND_ALIASES[normalizeToken(value)] ?? 'mcq';
}

/** Whether a filter token is a recognised format (including legacy spellings). */
export function isKnownQuestionKind(value: unknown): boolean {
  return (
    typeof value === 'string' &&
    Object.prototype.hasOwnProperty.call(QUESTION_KIND_ALIASES, normalizeToken(value))
  );
}

/** Conceptual style of a question; independent of `QuestionKind`. */
export type QuestionType = (typeof QUESTION_TYPES)[number];

/** Optional display labels for the question-style taxonomy. */
export const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  conceptual: 'Conceptual',
  scenario: 'Scenario',
  application: 'Application',
  analytical: 'Analytical',
  direct: 'Direct',
};

export const QUESTION_TYPE_ALIASES: Record<string, QuestionType> = {
  concept: 'conceptual',
  concepts: 'conceptual',
  conceptual: 'conceptual',
  theory: 'conceptual',
  theoretical: 'conceptual',
  scenario: 'scenario',
  scenarios: 'scenario',
  scenario_based: 'scenario',
  case: 'scenario',
  cases: 'scenario',
  case_study: 'scenario',
  case_studies: 'scenario',
  application: 'application',
  applications: 'application',
  applied: 'application',
  practical: 'application',
  application_based: 'application',
  real_world: 'application',
  analytic: 'analytical',
  analytical: 'analytical',
  analysis: 'analytical',
  analyze: 'analytical',
  analyse: 'analytical',
  // `direct` is a conceptual style; MCQs remain an answer format (`questionKind`).
  direct: 'direct',
  diect: 'direct',
  direct_mcq: 'direct',
  directquestion: 'direct',
};

/**
 * Maps legacy and human-friendly spellings onto the canonical question style.
 * Unknown or non-string values fall back to `conceptual` so old bank rows keep
 * working.
 */
export function normalizeQuestionType(value: unknown): QuestionType {
  if (typeof value !== 'string') return 'conceptual';
  return QUESTION_TYPE_ALIASES[normalizeToken(value)] ?? 'conceptual';
}

/** Whether a filter token is a recognised style (including legacy spellings). */
export function isKnownQuestionType(value: unknown): boolean {
  return (
    typeof value === 'string' &&
    Object.prototype.hasOwnProperty.call(QUESTION_TYPE_ALIASES, normalizeToken(value))
  );
}

export interface CategorySnapshot {
  id: string;
  name: string;
  description: string;
  weightPercent: number;
  sortOrder: number;
}

export interface QuestionSnapshot {
  id: string;
  /** Topic id in the catalog bank; category id in the legacy file bank. */
  categoryId: string;
  subjectId?: string;
  chapterId?: string;
  topicId?: string;
  concept: string;
  difficulty: Difficulty;
  type: QuestionType;
  /** Answer format (MCQ or written response). */
  questionKind: QuestionKind;
  /** Reference answer for short/long answer questions. */
  expectedAnswer?: string | null;
  /** Optional grading guidance for written answers. */
  answerHint?: string | null;
  prompt: string;
  options: string[];
  correctOption: number;
  /** Optional admin-uploaded media served from private Supabase Storage. */
  imageUrl?: string | null;
  attachmentUrl?: string | null;
  attachmentTitle?: string | null;
}

export interface QuestionFilter {
  categoryIds?: string[];
  difficulties?: Difficulty[];
  questionKinds?: QuestionKind[];
  /** Conceptual styles to allow; empty/absent means every style. */
  types?: QuestionType[];
  difficultyMode?: DifficultyMode;
}

export interface CategoryBlueprint extends CategorySnapshot {
  questionCount: number;
}
