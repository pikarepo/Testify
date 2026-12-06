import { describe, expect, test } from 'bun:test';
import type { GradedResponse } from 'app-domain';
import { toAttemptResponseRows } from '../modules/attempt/infrastructure/repositories/attempt-mappers';

function expectSnakeCaseOnly(rows: Array<Record<string, unknown>>) {
  const camelCaseKeys = Object.keys(rows[0] ?? {}).filter((key) => /[a-z][A-Z]/.test(key));
  expect(camelCaseKeys).toEqual([]);
}

/** The submit_attempt RPC reads snake_case keys; camelCase inserts null question ids. */
describe('attempt submission payload', () => {
  test('maps graded responses to the columns expected by submit_attempt', () => {
    const response: GradedResponse = {
      position: 1,
      questionId: 'question-1',
      categoryId: 'category-1',
      concept: 'Concept',
      difficulty: 'moderate',
      questionKind: 'mcq',
      prompt: 'Prompt',
      options: ['A', 'B', 'C', 'D'],
      selectedOption: 2,
      correctOption: 2,
      answerText: null,
      isCorrect: true,
      gradingStatus: 'graded',
      awardedMarks: 0,
      feedback: null,
      expectedAnswer: null,
      timeSpentSeconds: 7,
    };
    const rows = toAttemptResponseRows([response]);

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
        question_kind: 'mcq',
        answer_text: null,
        grading_status: 'graded',
        awarded_marks: 0,
        feedback: null,
        expected_answer: null,
        subject_id: null,
        midterm_id: null,
      },
    ]);
    expectSnakeCaseOnly(rows);
  });

  test('maps written responses with grading and subject context', () => {
    const response: GradedResponse = {
      position: 2,
      questionId: 'question-2',
      categoryId: 'category-2',
      concept: 'Written concept',
      difficulty: 'difficult',
      questionKind: 'short_answer',
      prompt: 'Explain the concept in your own words.',
      options: [],
      selectedOption: null,
      correctOption: -1,
      answerText: 'A concise explanation.',
      isCorrect: false,
      gradingStatus: 'pending_review',
      awardedMarks: 0,
      feedback: null,
      expectedAnswer: 'Reference answer',
      timeSpentSeconds: 42,
    };
    const rows = toAttemptResponseRows([response], {
      subjectId: 'subject-1',
      midtermId: 'midterm-1',
    });

    expect(rows).toEqual([
      {
        question_id: 'question-2',
        category_id: 'category-2',
        concept: 'Written concept',
        difficulty: 'difficult',
        prompt: 'Explain the concept in your own words.',
        options: [],
        selected_option: null,
        correct_option: -1,
        is_correct: false,
        time_spent_seconds: 42,
        position: 2,
        question_kind: 'short_answer',
        answer_text: 'A concise explanation.',
        grading_status: 'pending_review',
        awarded_marks: 0,
        feedback: null,
        expected_answer: 'Reference answer',
        subject_id: 'subject-1',
        midterm_id: 'midterm-1',
      },
    ]);
    expectSnakeCaseOnly(rows);
  });
});
