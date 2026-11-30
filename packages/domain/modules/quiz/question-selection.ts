import { BadRequestError } from '../../errors/app-error';
import {
  DIFFICULTY_MODES,
  normalizeQuestionKind,
  normalizeQuestionType,
  type CategorySnapshot,
  type Difficulty,
  type DifficultyMode,
  type QuestionFilter,
  type QuestionKind,
  type QuestionSnapshot,
  type QuestionType,
} from './quiz.types';

export interface SelectQuestionsInput {
  count: number;
  categories: CategorySnapshot[];
  questions: QuestionSnapshot[];
  categoryIds?: string[];
  random?: () => number;
  /** Bank-style filter; kinds, styles and difficulty are applied while selecting. */
  filter?: QuestionFilter;
  /** Shorthand for `filter.questionKinds`. */
  questionKinds?: QuestionKind[];
  /** Shorthand for `filter.types`. */
  types?: QuestionType[];
  /** Shorthand for `filter.difficultyMode`. */
  difficultyMode?: DifficultyMode;
}

const DEFAULT_RANDOM = () => Math.random();

function shuffle<T>(items: T[], random: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    const current = copy[i];
    const target = copy[j];
    if (current === undefined || target === undefined) continue;
    copy[i] = target;
    copy[j] = current;
  }
  return copy;
}

function filterByKinds(
  questions: QuestionSnapshot[],
  kinds?: QuestionKind[],
): QuestionSnapshot[] {
  if (!kinds || kinds.length === 0) return questions;
  // Legacy spellings ('multiple_choice', 'short', 'long', ...) are accepted.
  const allowed = new Set(kinds.map(normalizeQuestionKind));
  return questions.filter((question) => allowed.has(normalizeQuestionKind(question.questionKind)));
}

function filterByTypes(
  questions: QuestionSnapshot[],
  types?: QuestionType[],
): QuestionSnapshot[] {
  if (!types || types.length === 0) return questions;
  // Legacy spellings ('case_study', 'applied', ...) are accepted, like kinds.
  const allowed = new Set(types.map(normalizeQuestionType));
  return questions.filter((question) => allowed.has(normalizeQuestionType(question.type)));
}

function filterByDifficulties(
  questions: QuestionSnapshot[],
  difficulties?: Difficulty[],
): QuestionSnapshot[] {
  if (!difficulties || difficulties.length === 0) return questions;
  const allowed = new Set(difficulties.map((value) => String(value).trim().toLowerCase()));
  return questions.filter((question) =>
    allowed.has(String(question.difficulty).trim().toLowerCase()),
  );
}

function normalizeDifficultyMode(value: DifficultyMode | undefined): DifficultyMode {
  if (typeof value !== 'string') return 'mixed';
  const mode = value.trim().toLowerCase();
  return (DIFFICULTY_MODES as readonly string[]).includes(mode) ? (mode as DifficultyMode) : 'mixed';
}

function filterByDifficultyMode(
  questions: QuestionSnapshot[],
  mode?: DifficultyMode,
): QuestionSnapshot[] {
  const effective = normalizeDifficultyMode(mode);
  if (effective === 'mixed') return questions;
  return questions.filter((question) => question.difficulty === effective);
}

/** Pure pool filter shared by selection and callers that want the same semantics. */
export function filterQuestionPool(
  questions: QuestionSnapshot[],
  filter?: QuestionFilter,
): QuestionSnapshot[] {
  if (!filter) return questions;
  const byKind = filterByKinds(questions, filter.questionKinds);
  const byType = filterByTypes(byKind, filter.types);
  const byDifficulty = filterByDifficulties(byType, filter.difficulties);
  return filterByDifficultyMode(byDifficulty, filter.difficultyMode);
}

/**
 * Largest-remainder allocation of a test length across categories by weight.
 * Weights are renormalised over the categories actually in scope.
 */
export function allocateQuestionsByWeight(
  count: number,
  categories: CategorySnapshot[],
): Map<string, number> {
  const inScope = categories.filter((category) => category.weightPercent > 0);
  const allocation = new Map<string, number>();
  if (inScope.length === 0 || count <= 0) return allocation;

  const totalWeight = inScope.reduce((sum, category) => sum + category.weightPercent, 0);
  const remainders: Array<{ id: string; remainder: number; sortOrder: number }> = [];
  let assigned = 0;

  for (const category of inScope) {
    const exact = (count * category.weightPercent) / totalWeight;
    const base = Math.floor(exact);
    allocation.set(category.id, base);
    assigned += base;
    remainders.push({
      id: category.id,
      remainder: exact - base,
      sortOrder: category.sortOrder,
    });
  }

  remainders.sort((a, b) => b.remainder - a.remainder || a.sortOrder - b.sortOrder);
  let index = 0;
  while (assigned < count && remainders.length > 0) {
    const entry = remainders[index % remainders.length];
    if (!entry) break;
    allocation.set(entry.id, (allocation.get(entry.id) ?? 0) + 1);
    assigned += 1;
    index += 1;
  }

  return allocation;
}

/**
 * Picks `size` questions from one category, cycling through difficulty buckets
 * so every selected set mixes difficulties (unless the pool is already limited
 * to one level). Presentation order is shuffled separately at the end, so this
 * governs the mix rather than the final order.
 */
function takeSpread(
  pool: QuestionSnapshot[],
  size: number,
  random: () => number,
): QuestionSnapshot[] {
  if (size <= 0) return [];
  const buckets: Record<Difficulty, QuestionSnapshot[]> = {
    easy: [],
    moderate: [],
    difficult: [],
  };
  for (const question of shuffle(pool, random)) {
    buckets[question.difficulty]?.push(question);
  }

  const preference: Difficulty[] = ['moderate', 'moderate', 'easy', 'difficult'];
  const picked: QuestionSnapshot[] = [];
  let cursor = 0;
  let guard = 0;
  while (picked.length < size && guard < size * 8) {
    const difficulty = preference[cursor % preference.length] ?? 'moderate';
    cursor += 1;
    guard += 1;
    const next = buckets[difficulty].pop();
    if (next) picked.push(next);
  }

  if (picked.length < size) {
    const used = new Set(picked.map((question) => question.id));
    const rest = shuffle(pool, random).filter((question) => !used.has(question.id));
    picked.push(...rest.slice(0, size - picked.length));
  }

  return picked;
}

/**
 * Builds one attempt's question set. Any allocation the bank cannot satisfy is
 * redistributed to categories that still have spare questions, so a test is
 * only rejected when the whole bank is too small.
 */
export function selectQuestions(input: SelectQuestionsInput): QuestionSnapshot[] {
  const { count, random = DEFAULT_RANDOM } = input;
  if (!Number.isInteger(count) || count < 1) {
    throw new BadRequestError('Question count must be a positive whole number.');
  }

  const requested = input.categoryIds ? new Set(input.categoryIds) : null;
  const categories = input.categories.filter(
    (category) => !requested || requested.has(category.id),
  );
  if (categories.length === 0) {
    throw new BadRequestError('None of the requested categories exist in the question bank.');
  }

  const filter: QuestionFilter = {
    ...input.filter,
    questionKinds: input.filter?.questionKinds ?? input.questionKinds,
    types: input.filter?.types ?? input.types,
    difficultyMode: input.filter?.difficultyMode ?? input.difficultyMode,
  };
  const mode = normalizeDifficultyMode(filter.difficultyMode);
  const kindPool = filterByDifficulties(
    filterByTypes(filterByKinds(input.questions, filter.questionKinds), filter.types),
    filter.difficulties,
  );

  const categoryIds = new Set(categories.map((category) => category.id));
  const seenIds = new Set<string>();
  const basePool = kindPool.filter((question) => {
    if (!categoryIds.has(question.categoryId) || seenIds.has(question.id)) return false;
    seenIds.add(question.id);
    return true;
  });

  // A specific difficulty is preferred, but never at the cost of failing the
  // whole selection: fall back to the mixed pool when it cannot fill the test.
  const restrictedPool = mode === 'mixed' ? basePool : filterByDifficultyMode(basePool, mode);
  const pool = mode === 'mixed' || restrictedPool.length >= count ? restrictedPool : basePool;
  if (pool.length < count) {
    throw new BadRequestError(
      `The question bank only has ${pool.length} question(s) for this selection; ${count} requested.`,
    );
  }

  const byCategory = new Map<string, QuestionSnapshot[]>();
  for (const question of pool) {
    const list = byCategory.get(question.categoryId) ?? [];
    list.push(question);
    byCategory.set(question.categoryId, list);
  }

  const allocation = allocateQuestionsByWeight(count, categories);
  if ([...allocation.values()].every((value) => value === 0)) {
    throw new BadRequestError('No category in scope has a positive weight.');
  }
  const selected: QuestionSnapshot[] = [];
  const unused = new Map<string, QuestionSnapshot[]>();

  for (const category of categories) {
    const available = byCategory.get(category.id) ?? [];
    const want = allocation.get(category.id) ?? 0;
    if (want <= 0) continue;
    const take = Math.min(want, available.length);
    selected.push(...takeSpread(available, take, random));
    // Zero-weight categories must never re-enter through shortfall redistribution.
    if (available.length > take && category.weightPercent > 0) {
      const used = new Set(selected.filter((q) => q.categoryId === category.id).map((q) => q.id));
      unused.set(
        category.id,
        available.filter((question) => !used.has(question.id)),
      );
    }
  }

  let shortfall = count - selected.length;
  while (shortfall > 0) {
    const withSpare = [...unused.entries()].filter(([, questions]) => questions.length > 0);
    if (withSpare.length === 0) break;
    for (const [, questions] of withSpare) {
      if (shortfall === 0) break;
      const next = questions.splice(Math.floor(random() * questions.length), 1)[0];
      if (next) {
        selected.push(next);
        shortfall -= 1;
      }
    }
  }

  if (selected.length !== count) {
    throw new BadRequestError('The question bank could not satisfy the requested test length.');
  }

  // Randomise presentation order; weights and difficulty mix are already fixed.
  return shuffle(selected, random);
}
