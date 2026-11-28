import { describe, expect, test } from 'bun:test';
import { toAttemptResponseRows } from '../modules/attempt/infrastructure/attempt.repository';

/** The submit_attempt RPC reads snake_case keys; camelCase inserts null question ids. */
describe('attempt submission payload', () => {
  test('maps graded responses to the columns expected by submit_attempt', () => {
    const rows = toAttemptResponseRows([
      {
        position: 1,
        questionId: 'question-1',
        categoryId: 'category-1',
        concept: 'Concept',
        difficulty: 'moderate',
        prompt: 'Prompt',
        options: ['A', 'B', 'C', 'D'],
        selectedOption: 2,
        correctOption: 2,
        isCorrect: true,
        timeSpentSeconds: 7,
      },
    ]);

    expect(rows).toEqual([
      {
        question_id: 'question-1',
        category_id: 'category-1',
        concept: 'Concept',
        difficulty: 'moderate',
        prompt: 'Prompt',
        options: ['A', 'B', 'C', 'D'],
        selected_option: 2,
        correct_option: 2,
        is_correct: true,
        time_spent_seconds: 7,
        position: 1,
      },
    ]);
    expect(Object.keys(rows[0] ?? {})).not.toContain('questionId');
  });
});
