import { QUESTION_TYPES } from 'app-domain';
import type { QuestionTypeValue } from 'app-shared';

/**
 * Question-style normalizers. `type` is a stable base column, so these values
 * can always be filtered in SQL. Unknown values are ignored rather than
 * narrowing a bank unexpectedly.
 */
export const ALL_QUESTION_TYPES: readonly QuestionTypeValue[] = QUESTION_TYPES;

const QUESTION_TYPE_ALIASES: Record<QuestionTypeValue, readonly string[]> = {
  conceptual: ['conceptual', 'concept'],
  scenario: ['scenario', 'scenario_based'],
  application: ['application', 'applied'],
  analytical: ['analytical', 'analysis'],
  direct: ['direct', 'diect'],
};

const QUESTION_TYPE_LOOKUP = new Map<string, QuestionTypeValue>(
  ALL_QUESTION_TYPES.flatMap((type) =>
    QUESTION_TYPE_ALIASES[type].map((alias) => [alias, type] as const),
  ),
);

function typeKey(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const key = value
    .trim()
    .toLowerCase()
    .replace(/[\s\-/]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');
  return key || null;
}

/** Single canonical style, or null for an absent/unknown value. */
export function normalizeQuestionType(value: unknown): QuestionTypeValue | null {
  const key = typeKey(value);
  return key ? (QUESTION_TYPE_LOOKUP.get(key) ?? null) : null;
}

function typeValues(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (typeof value === 'string') return value.split(',');
  return [];
}

/** Deduped canonical styles; also accepts CSV strings from query/body fallbacks. */
export function normalizeQuestionTypes(value: unknown): QuestionTypeValue[] {
  const types = new Set<QuestionTypeValue>();
  for (const item of typeValues(value)) {
    const type = normalizeQuestionType(item);
    if (type) types.add(type);
  }
  return [...types];
}

/** SQL `in` values: canonical styles plus legacy spellings. */
export function questionTypeFilterValues(value: unknown): string[] {
  const values = new Set<string>();
  for (const item of typeValues(value)) {
    const type = normalizeQuestionType(item);
    if (!type) continue;
    values.add(type);
    for (const alias of QUESTION_TYPE_ALIASES[type]) values.add(alias);
  }
  return [...values].slice(0, 30);
}
