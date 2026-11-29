import { describe, expect, test } from 'bun:test';
import { BadRequestError } from '../errors/app-error';
import {
  allocateQuestionsByWeight,
  selectQuestions,
} from '../modules/quiz/question-selection';
import type { CategorySnapshot, Difficulty, QuestionSnapshot } from '../modules/quiz/quiz.types';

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
        prompt: `Question ${index} about ${categoryId}?`,
        options: ['One', 'Two', 'Three', 'Four'],
        correctOption: index % 4,
      });
      index += 1;
    }
  }
  return questions;
}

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
      ['t1', 6.57], ['t2', 5.13], ['t3', 6.27], ['t4', 10], ['t5', 12],
      ['t6', 8], ['t7', 9], ['t8', 11], ['t9', 14], ['t10', 18.03],
    ].map(([id, weightPercent], position) => ({
      id: id as string,
      name: id as string,
      description: '',
      weightPercent: weightPercent as number,
      sortOrder: position,
    }));
    const allocation = allocateQuestionsByWeight(30, topics);
    expect(Object.fromEntries(allocation)).toEqual({
      t1: 2, t2: 2, t3: 2, t4: 3, t5: 4,
      t6: 2, t7: 3, t8: 3, t9: 4, t10: 5,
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

    const selected = selectQuestions({ count: 3, categories: weighted, questions, random: () => 0.4 });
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
    expect(selected.every((question) => question.options.join('|') === 'First|Second|Third|Fourth')).toBe(true);
  });
});
