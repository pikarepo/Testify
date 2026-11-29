import { BadRequestError } from '../../errors/app-error';
import type { CategorySnapshot, Difficulty, QuestionSnapshot } from './quiz.types';

export interface SelectQuestionsInput {
  count: number;
  categories: CategorySnapshot[];
  questions: QuestionSnapshot[];
  categoryIds?: string[];
  random?: () => number;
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
 * so every selected set mixes difficulties. Presentation order is shuffled
 * separately at the end, so this governs the mix rather than the final order.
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
    buckets[question.difficulty].push(question);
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

  const categoryIds = new Set(categories.map((category) => category.id));
  const seenIds = new Set<string>();
  const pool = input.questions.filter((question) => {
    if (!categoryIds.has(question.categoryId) || seenIds.has(question.id)) return false;
    seenIds.add(question.id);
    return true;
  });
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
