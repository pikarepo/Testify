/**
 * Catalog-local normalizers for the answer-kind and difficulty-mode fields.
 *
 * They deliberately do not depend on app-domain so the catalog keeps working
 * with older DTO/schema versions: anything unknown degrades to `mcq` and an
 * absent difficulty mode means "mixed" (no SQL filter).
 */

export type QuestionKindValue = 'mcq' | 'short_answer' | 'long_answer';
export type DifficultyModeValue = 'easy' | 'moderate' | 'difficult' | 'mixed';

/** Legacy spellings kept so SQL filters still match pre-0018 text values. */
const KIND_ALIASES: Record<QuestionKindValue, string[]> = {
  mcq: ['mcq', 'mcqs', 'multiple', 'multiple_choice', 'objective'],
  short_answer: ['short_answer', 'short', 'shortanswer', 'short_qa', 'qa'],
  long_answer: ['long_answer', 'long', 'longanswer', 'essay'],
};

/** Maps legacy spellings onto the canonical answer-kind values. */
export function normalizeQuestionKind(value: unknown): QuestionKindValue {
  if (typeof value !== 'string') return 'mcq';
  const normalized = value
    .trim()
    .toLowerCase()
    .replace(/[\s\-/]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');
  switch (normalized) {
    case 'mcq':
    case 'mcqs':
    case 'multiple':
    case 'multiple_choice':
    case 'multiple_choices':
    case 'objective':
      return 'mcq';
    case 'short':
    case 'shorts':
    case 'short_answer':
    case 'short_answers':
    case 'shortanswer':
    case 'short_qa':
    case 'qa':
    case 'q_a':
      return 'short_answer';
    case 'long':
    case 'longs':
    case 'long_answer':
    case 'long_answers':
    case 'longanswer':
    case 'essay':
      return 'long_answer';
    default:
      return 'mcq';
  }
}

/** Deduped canonical kinds; an absent/invalid list yields no filter at all. */
export function normalizeQuestionKinds(value: unknown): QuestionKindValue[] {
  if (!Array.isArray(value)) return [];
  const kinds = new Set<QuestionKindValue>();
  for (const item of value) kinds.add(normalizeQuestionKind(item));
  return [...kinds];
}

/**
 * Values sent to PostgREST's `in` filter. Legacy spellings are included so a
 * database still holding old text can match too; the canonical value always
 * accompanies them.
 */
export function questionKindFilterValues(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const values = new Set<string>();
  for (const item of value) {
    if (typeof item !== 'string') continue;
    const raw = item.trim().toLowerCase();
    if (raw) values.add(raw);
    const kind = normalizeQuestionKind(item);
    values.add(kind);
    for (const alias of KIND_ALIASES[kind]) values.add(alias);
  }
  return [...values].slice(0, 30);
}

/** `undefined` means no filter; `mixed` is likewise a no-op in SQL. */
export function normalizeDifficultyMode(value: unknown): DifficultyModeValue | undefined {
  if (typeof value !== 'string') return undefined;
  const normalized = value.trim().toLowerCase();
  if (normalized === 'easy' || normalized === 'moderate' || normalized === 'difficult') {
    return normalized;
  }
  if (normalized === 'mixed') return 'mixed';
  return undefined;
}

/**
 * Text columns are nullable; anything else (including an empty string, which
 * the SQL importer stores as NULL) degrades to null.
 */
export function nullableText(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}
