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
});
