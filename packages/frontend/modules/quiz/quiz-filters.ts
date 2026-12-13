import { QUESTION_TYPES } from 'app-domain';
import type { Id, QuestionTypeValue, searchType } from 'app-shared';

const DIRECT_TYPE = 'direct' as const;

/**
 * Canonical question styles. `direct` is supported defensively even if the
 * shared literal has not caught up yet; do not add answer formats here.
 */
export const QUESTION_TYPE_FILTERS = (
  (QUESTION_TYPES as readonly string[]).includes(DIRECT_TYPE)
    ? QUESTION_TYPES
    : ([...QUESTION_TYPES, DIRECT_TYPE] as const)
) as readonly (QuestionTypeValue | typeof DIRECT_TYPE)[];
export type QuestionTypeFilter = (typeof QUESTION_TYPE_FILTERS)[number];

const QUESTION_TYPE_LABEL_ENTRIES: Record<string, string> = {
  conceptual: 'Conceptual',
  scenario: 'Scenario',
  application: 'Application',
  analytical: 'Analytical',
  direct: 'Direct',
};

export const QUESTION_TYPE_LABELS = Object.fromEntries(
  QUESTION_TYPE_FILTERS.map((type) => [
    type,
    QUESTION_TYPE_LABEL_ENTRIES[type] ?? type.charAt(0).toUpperCase() + type.slice(1),
  ]),
) as Record<QuestionTypeFilter, string>;

/** Matches the repeated/comma-separated handling of the web `parseQuizQuery`. */
function multiParam(params: URLSearchParams, key: string): string[] {
  return [
    ...new Set(
      params
        .getAll(key)
        .flatMap((value) => value.split(','))
        .map((value) => value.trim())
        .filter(Boolean),
    ),
  ];
}

export function normalizeQuestionType(value: string): QuestionTypeFilter | undefined {
  const normalized = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (
    normalized === 'diect' ||
    normalized === 'direct_mcq' ||
    normalized === 'directquestion' ||
    normalized === 'direct_question'
  ) {
    return DIRECT_TYPE;
  }
  const singular = normalized.endsWith('s') ? normalized.slice(0, -1) : normalized;
  return QUESTION_TYPE_FILTERS.find((type) => type === normalized || type === singular);
}

/** Reads `type`/`types` deep links defensively; unknown values are ignored. */
export function parseQuestionTypeQuery(search: searchType): QuestionTypeFilter[] {
  const params = new URLSearchParams(search);
  const values = [...multiParam(params, 'types'), ...multiParam(params, 'type')];
  return [
    ...new Set(
      values
        .map(normalizeQuestionType)
        .filter((value): value is QuestionTypeFilter => Boolean(value)),
    ),
  ];
}

/** Label for a style carried on a question/response; `null` when unavailable. */
export function questionTypeLabel(value: string | null | undefined): string | null {
  const type = value ? normalizeQuestionType(value) : undefined;
  return type ? QUESTION_TYPE_LABELS[type] : null;
}

export interface MidtermScopeLike {
  id: Id;
  isActive?: boolean;
}

export interface MidtermProgressScopeLike {
  midtermId: Id;
  isActive?: boolean;
  current?: boolean;
}

/**
 * The admin-configured current midterm always wins. Catalog/progress flags are
 * only fallbacks so students never have to pick a semester or midterm.
 */
export function resolveCurrentMidtermId(
  currentMidtermId: Id | null | undefined,
  progressMidterms: readonly MidtermProgressScopeLike[] = [],
  catalogMidterms: readonly MidtermScopeLike[] = [],
): string {
  if (currentMidtermId) return currentMidtermId;
  const progressCurrent = progressMidterms.find((item) => item.current || item.isActive);
  if (progressCurrent) return progressCurrent.midtermId;
  return catalogMidterms.find((item) => item.isActive)?.id ?? '';
}
