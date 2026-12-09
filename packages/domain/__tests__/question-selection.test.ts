import { describe, expect, test } from 'bun:test';
import { BadRequestError } from '../errors/app-error';
import {
  allocateQuestionsByWeight,
  filterQuestionPool,
  selectQuestions,
} from '../modules/quiz/question-selection';
import {
  type CategorySnapshot,
  DIFFICULTIES,
  DIFFICULTY_LEVELS,
  DIFFICULTY_MODES,
  type Difficulty,
  normalizeQuestionKind,
  QUESTION_KIND_LABELS,
  QUESTION_KINDS,
  type QuestionKind,
  type QuestionSnapshot,
} from '../modules/quiz/quiz.types';

const categories: CategorySnapshot[] = [
  { id: 'a', name: 'A', description: 'Category A description', weightPercent: 50, sortOrder: 1 },
  { id: 'b', name: 'B', description: 'Category B description', weightPercent: 30, sortOrder: 2 },
  { id: 'c', name: 'C', description: 'Category C description', weightPercent: 20, sortOrder: 3 },
];

function bank(counts: Record<string, number>): QuestionSnapshot[] {
  const questions: QuestionSnapshot[] = [];
  const difficulties: Difficulty[] = ['easy', 'moderate', 'difficult'];
  let index = 1;
  for (const [categoryId, total] of Object.entries(counts)) {
    for (let i = 0; i < total; i++) {
      questions.push({
        id: `q${String(index).padStart(3, '0')}`,
        categoryId,
        concept: `${categoryId} concept ${i % 3}`,
        difficulty: difficulties[i % 3] ?? 'moderate',
        type: 'conceptual',
        questionKind: 'mcq',
        prompt: `Question ${index} about ${categoryId}?`,
        options: ['One', 'Two', 'Three', 'Four'],
        correctOption: index % 4,
      });
      index += 1;
    }
  }
  return questions;
}

/** Bank covering every kind/difficulty combination independently. */
function labeledBank(): QuestionSnapshot[] {
  return bank({ a: 30, b: 30 }).map((question, index) => ({
    ...question,
    questionKind: QUESTION_KINDS[Math.floor(index / 3) % QUESTION_KINDS.length] ?? 'mcq',
    difficulty: DIFFICULTY_LEVELS[index % DIFFICULTY_LEVELS.length] ?? 'moderate',
  }));
}

describe('question kind and difficulty contracts', () => {
  test('exposes the documented constants and labels', () => {
    expect(QUESTION_KINDS).toEqual(['mcq', 'short_answer', 'long_answer']);
    expect(DIFFICULTY_LEVELS).toEqual(['easy', 'moderate', 'difficult']);
    expect(DIFFICULTIES).toBe(DIFFICULTY_LEVELS);
    expect(DIFFICULTY_MODES).toEqual(['easy', 'moderate', 'difficult', 'mixed']);
    expect(QUESTION_KIND_LABELS).toEqual({
      mcq: 'MCQs',
      short_answer: 'Short Q/A',
      long_answer: 'Long Q/A',
    });
  });

  test('normalizeQuestionKind accepts canonical values, legacy aliases and defaults', () => {
    const cases: Array<[unknown, QuestionKind]> = [
      ['mcq', 'mcq'],
      ['MCQ', 'mcq'],
      ['multiple_choice', 'mcq'],
      [' Multiple-Choice ', 'mcq'],
      ['short', 'short_answer'],
      ['SHORT_ANSWER', 'short_answer'],
      ['qa', 'short_answer'],
      ['Short Q/A', 'short_answer'],
      ['long', 'long_answer'],
      ['long answer', 'long_answer'],
      ['LONG_ANSWER', 'long_answer'],
      [undefined, 'mcq'],
      [null, 'mcq'],
      [42, 'mcq'],
      ['something-else', 'mcq'],
    ];
    for (const [input, expected] of cases) {
      expect(normalizeQuestionKind(input)).toBe(expected);
    }
  });

  test('filterQuestionPool applies kinds, difficulty lists and modes', () => {
    const questions = labeledBank();
    const short = filterQuestionPool(questions, { questionKinds: ['short_answer'] });
    expect(short.length).toBeGreaterThan(0);
    expect(short.every((question) => question.questionKind === 'short_answer')).toBe(true);

    const legacy = filterQuestionPool(questions, {
      questionKinds: ['multiple_choice' as QuestionKind],
    });
    expect(legacy.length).toBeGreaterThan(0);
    expect(legacy.every((question) => question.questionKind === 'mcq')).toBe(true);

    const easyShort = filterQuestionPool(questions, {
      questionKinds: ['short_answer'],
      difficulties: ['easy'],
    });
    expect(easyShort.length).toBeGreaterThan(0);
    expect(easyShort.every((question) => question.difficulty === 'easy')).toBe(true);

    const difficult = filterQuestionPool(questions, { difficultyMode: 'difficult' });
    expect(difficult.every((question) => question.difficulty === 'difficult')).toBe(true);
  });
});

describe('question selection filters', () => {
  test('selects only the requested question kinds', () => {
    const selected = selectQuestions({
      count: 10,
      categories,
      questions: labeledBank(),
      filter: { questionKinds: ['long_answer'] },
      random: () => 0.4,
    });
    expect(selected).toHaveLength(10);
    expect(selected.every((question) => question.questionKind === 'long_answer')).toBe(true);
  });

  test('accepts multiple kinds and legacy aliases in the filter', () => {
    const selected = selectQuestions({
      count: 8,
      categories,
      questions: labeledBank(),
      filter: {
        questionKinds: ['multiple_choice' as QuestionKind, 'short_answer'],
      },
      random: () => 0.4,
    });
    expect(selected).toHaveLength(8);
    expect(
      selected.every((question) => ['mcq', 'short_answer'].includes(question.questionKind)),
    ).toBe(true);
  });

  test('restricts the pool to a specific difficulty mode', () => {
    const selected = selectQuestions({
      count: 12,
      categories,
      questions: labeledBank(),
      filter: { difficultyMode: 'easy' },
      random: () => 0.4,
    });
    expect(selected).toHaveLength(12);
    expect(selected.every((question) => question.difficulty === 'easy')).toBe(true);
  });

  test('combines a kind filter with a difficulty mode', () => {
    const selected = selectQuestions({
      count: 5,
      categories,
      questions: labeledBank(),
      filter: { questionKinds: ['short_answer'], difficultyMode: 'difficult' },
      random: () => 0.4,
    });
    expect(selected).toHaveLength(5);
    expect(
      selected.every(
        (question) =>
          question.questionKind === 'short_answer' && question.difficulty === 'difficult',
      ),
    ).toBe(true);
  });

  test('keeps the kind filter when the difficulty mode falls back', () => {
    const selected = selectQuestions({
      count: 10,
      categories,
      questions: labeledBank(),
      filter: { questionKinds: ['short_answer'], difficultyMode: 'difficult' },
      random: () => 0.4,
    });
    expect(selected).toHaveLength(10);
    expect(selected.every((question) => question.questionKind === 'short_answer')).toBe(true);
    expect(selected.some((question) => question.difficulty !== 'difficult')).toBe(true);
  });

  test('keeps the mixed spread by default and when explicitly requested', () => {
    const questions = labeledBank();
    for (const filter of [undefined, { difficultyMode: 'mixed' as const }]) {
      const selected = selectQuestions({
        count: 12,
        categories,
        questions,
        filter,
        random: () => 0.5,
      });
      expect(selected).toHaveLength(12);
      expect(new Set(selected.map((question) => question.difficulty)).size).toBeGreaterThan(1);
    }
  });

  test('falls back to the mixed pool when the requested level cannot fill the test', () => {
    const questions = labeledBank().map((question, index) => ({
      ...question,
      difficulty: (index < 2 ? 'easy' : 'moderate') as Difficulty,
    }));
    const selected = selectQuestions({
      count: 10,
      categories,
      questions,
      filter: { difficultyMode: 'easy' },
      random: () => 0.4,
    });
    expect(selected).toHaveLength(10);
    // Only two easy questions exist, so the fallback must supply the rest.
    expect(selected.some((question) => question.difficulty !== 'easy')).toBe(true);
  });

  test('supports top-level kind and mode shorthands', () => {
    const selected = selectQuestions({
      count: 6,
      categories,
      questions: labeledBank(),
      questionKinds: ['mcq'],
      difficultyMode: 'moderate',
      random: () => 0.4,
    });
    expect(selected).toHaveLength(6);
    expect(
      selected.every(
        (question) => question.questionKind === 'mcq' && question.difficulty === 'moderate',
      ),
    ).toBe(true);
  });
});

describe('allocateQuestionsByWeight', () => {
  test('allocates the full count using category weights', () => {
    const allocation = allocateQuestionsByWeight(10, categories);
    expect([...allocation.values()].reduce((sum, value) => sum + value, 0)).toBe(10);
    expect(allocation.get('a')).toBe(5);
    expect(allocation.get('b')).toBe(3);
    expect(allocation.get('c')).toBe(2);
  });

  test('largest remainder allocates realistic topic weights exactly', () => {
    const topics: CategorySnapshot[] = [
      ['t1', 6.57],
      ['t2', 5.13],
      ['t3', 6.27],
      ['t4', 10],
      ['t5', 12],
      ['t6', 8],
      ['t7', 9],
      ['t8', 11],
      ['t9', 14],
      ['t10', 18.03],
    ].map(([id, weightPercent], position) => ({
      id: id as string,
      name: id as string,
      description: '',
      weightPercent: weightPercent as number,
      sortOrder: position,
    }));
    const allocation = allocateQuestionsByWeight(30, topics);
    expect(Object.fromEntries(allocation)).toEqual({
      t1: 2,
      t2: 2,
      t3: 2,
      t4: 3,
      t5: 4,
      t6: 2,
      t7: 3,
      t8: 3,
      t9: 4,
      t10: 5,
    });
    expect([...allocation.values()].reduce((sum, value) => sum + value, 0)).toBe(30);
  });

  test('renormalises weights over an in-scope subset', () => {
    const subset = categories.slice(0, 3).map((category, index) => ({
      ...category,
      weightPercent: [6.57, 5.13, 6.27][index] ?? 0,
    }));
    const allocation = allocateQuestionsByWeight(30, subset);
    expect(allocation.get('a')).toBe(11);
    expect(allocation.get('b')).toBe(9);
    expect(allocation.get('c')).toBe(10);
  });
});

describe('selectQuestions', () => {
  test('returns the requested number without duplicates', () => {
    const questions = bank({ a: 30, b: 20, c: 20 });
    const selected = selectQuestions({ count: 20, categories, questions, random: () => 0.4 });
    expect(selected).toHaveLength(20);
    expect(new Set(selected.map((question) => question.id)).size).toBe(20);
  });

  test('respects a category filter and renormalises weights', () => {
    const questions = bank({ a: 30, b: 20, c: 20 });
    const selected = selectQuestions({
      count: 8,
      categories,
      questions,
      categoryIds: ['b'],
      random: () => 0.2,
    });
    expect(selected).toHaveLength(8);
    expect(selected.every((question) => question.categoryId === 'b')).toBe(true);
  });

  test('spreads difficulty across the selected set', () => {
    const questions = bank({ a: 30, b: 20, c: 20 });
    const selected = selectQuestions({ count: 12, categories, questions, random: () => 0.5 });
    const difficulties = new Set(selected.map((question) => question.difficulty));
    expect(difficulties.size).toBeGreaterThan(1);
  });

  test('throws when the bank cannot satisfy the request', () => {
    const questions = bank({ a: 5, b: 5, c: 5 });
    expect(() => selectQuestions({ count: 20, categories, questions })).toThrow(BadRequestError);
  });

  test('throws for an unknown category selection', () => {
    const questions = bank({ a: 30, b: 20, c: 20 });
    expect(() =>
      selectQuestions({ count: 5, categories, questions, categoryIds: ['missing'] }),
    ).toThrow(BadRequestError);
  });

  test('never selects questions from a zero-weight category', () => {
    const weighted: CategorySnapshot[] = [
      { ...categories[0]!, id: 'a', weightPercent: 100 },
      { ...categories[1]!, id: 'b', weightPercent: 0 },
    ];
    const questions = bank({ a: 3, b: 10 });
    // Only 3 questions carry positive weight, so a 5-question test must fail
    // rather than silently borrowing from the zero-weight category.
    expect(() =>
      selectQuestions({ count: 5, categories: weighted, questions, random: () => 0.4 }),
    ).toThrow(BadRequestError);

    const selected = selectQuestions({
      count: 3,
      categories: weighted,
      questions,
      random: () => 0.4,
    });
    expect(selected.every((question) => question.categoryId === 'a')).toBe(true);
  });

  test('rejects a selection when every category has zero weight', () => {
    const weighted = categories.map((category) => ({ ...category, weightPercent: 0 }));
    expect(() =>
      selectQuestions({ count: 4, categories: weighted, questions: bank({ a: 5, b: 5, c: 5 }) }),
    ).toThrow(BadRequestError);
  });

  test('deduplicates questions by id', () => {
    const questions = bank({ a: 3, b: 3 });
    questions.push({ ...questions[0]! });
    const selected = selectQuestions({ count: 4, categories, questions, random: () => 0.4 });
    expect(new Set(selected.map((question) => question.id)).size).toBe(4);
  });

  test('keeps options and correctOption intact through selection', () => {
    const questions = bank({ a: 10, b: 10, c: 10 }).map((question) => ({
      ...question,
      options: ['First', 'Second', 'Third', 'Fourth'],
      correctOption: 2,
    }));
    const selected = selectQuestions({ count: 6, categories, questions, random: () => 0.4 });
    expect(selected.every((question) => question.correctOption === 2)).toBe(true);
    expect(
      selected.every((question) => question.options.join('|') === 'First|Second|Third|Fourth'),
    ).toBe(true);
  });
});
