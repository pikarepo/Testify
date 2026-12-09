import { describe, expect, test } from 'bun:test';
import { filterQuestionPool, selectQuestions } from '../modules/quiz/question-selection';
import {
  type CategorySnapshot,
  DIFFICULTY_LEVELS,
  type Difficulty,
  normalizeQuestionType,
  QUESTION_TYPE_LABELS,
  QUESTION_TYPES,
  type QuestionSnapshot,
  type QuestionType,
} from '../modules/quiz/quiz.types';

const categories: CategorySnapshot[] = [
  { id: 'a', name: 'A', description: 'Category A', weightPercent: 50, sortOrder: 1 },
  { id: 'b', name: 'B', description: 'Category B', weightPercent: 50, sortOrder: 2 },
];

/** Every style appears in both categories and across all difficulty levels. */
function typedBank(): QuestionSnapshot[] {
  const questions: QuestionSnapshot[] = [];
  let index = 0;
  for (const type of QUESTION_TYPES) {
    for (let slot = 0; slot < 6; slot += 1) {
      for (const categoryId of ['a', 'b']) {
        questions.push({
          id: `q${String(index).padStart(3, '0')}`,
          categoryId,
          concept: `${type} concept`,
          difficulty: DIFFICULTY_LEVELS[slot % DIFFICULTY_LEVELS.length] ?? 'moderate',
          type,
          questionKind: 'mcq',
          prompt: `Question ${index} about ${type}?`,
          options: ['One', 'Two', 'Three', 'Four'],
          correctOption: index % 4,
        });
        index += 1;
      }
    }
  }
  return questions;
}

describe('question type taxonomy', () => {
  test('exposes canonical styles and labels', () => {
    expect(QUESTION_TYPES).toEqual([
      'conceptual',
      'scenario',
      'application',
      'analytical',
      'direct',
    ]);
    expect(QUESTION_TYPE_LABELS).toEqual({
      conceptual: 'Conceptual',
      scenario: 'Scenario',
      application: 'Application',
      analytical: 'Analytical',
      direct: 'Direct',
    });
  });

  test('normalizeQuestionType accepts canonical, legacy and human spellings', () => {
    const cases: Array<[unknown, QuestionType]> = [
      ['conceptual', 'conceptual'],
      ['CONCEPTUAL', 'conceptual'],
      ['concept', 'conceptual'],
      ['theoretical', 'conceptual'],
      ['scenario', 'scenario'],
      [' Scenario-Based ', 'scenario'],
      ['case study', 'scenario'],
      ['application', 'application'],
      ['applied', 'application'],
      ['real-world', 'application'],
      ['analytical', 'analytical'],
      ['Analysis', 'analytical'],
      ['  Analyze  ', 'analytical'],
      ['direct', 'direct'],
      ['diect', 'direct'],
      ['direct mcq', 'direct'],
      ['direct-mcq', 'direct'],
      ['direct_mcq', 'direct'],
      ['DirectQuestion', 'direct'],
      [undefined, 'conceptual'],
      [null, 'conceptual'],
      [42, 'conceptual'],
      ['something-else', 'conceptual'],
    ];
    for (const [input, expected] of cases) {
      expect(normalizeQuestionType(input)).toBe(expected);
    }
  });
});

describe('filterQuestionPool with question styles', () => {
  test('keeps only the requested style', () => {
    const filtered = filterQuestionPool(typedBank(), { types: ['scenario'] });
    expect(filtered.length).toBeGreaterThan(0);
    expect(filtered.every((question) => question.type === 'scenario')).toBe(true);
  });

  test('normalizes legacy values and deduplicates them', () => {
    const filtered = filterQuestionPool(typedBank(), {
      types: [
        'case_study' as QuestionType,
        'scenario',
        'applied' as QuestionType,
        'applied' as QuestionType,
      ],
    });
    expect(filtered.length).toBeGreaterThan(0);
    expect(filtered.every((question) => ['scenario', 'application'].includes(question.type))).toBe(
      true,
    );
  });

  test('supports the direct style like any other style', () => {
    const filtered = filterQuestionPool(typedBank(), {
      types: ['diect' as QuestionType, 'direct'],
    });
    expect(filtered.length).toBeGreaterThan(0);
    expect(filtered.every((question) => question.type === 'direct')).toBe(true);
  });

  test('an empty style list means no style filter', () => {
    const questions = typedBank();
    expect(filterQuestionPool(questions, { types: [] })).toHaveLength(questions.length);
  });

  test('combines styles, answer formats and difficulties', () => {
    const questions = typedBank().map((question) => ({
      ...question,
      questionKind: question.type === 'scenario' ? ('short_answer' as const) : ('mcq' as const),
    }));
    const filtered = filterQuestionPool(questions, {
      types: ['scenario'],
      questionKinds: ['short_answer'],
      difficulties: ['easy' as Difficulty],
    });
    expect(filtered.length).toBeGreaterThan(0);
    expect(
      filtered.every(
        (question) =>
          question.type === 'scenario' &&
          question.questionKind === 'short_answer' &&
          question.difficulty === 'easy',
      ),
    ).toBe(true);
  });
});

describe('selectQuestions with question styles', () => {
  test('selects only the styles supplied through the filter', () => {
    const selected = selectQuestions({
      count: 8,
      categories,
      questions: typedBank(),
      filter: { types: ['analytical'] },
      random: () => 0.4,
    });
    expect(selected).toHaveLength(8);
    expect(selected.every((question) => question.type === 'analytical')).toBe(true);
  });

  test('supports the top-level types shorthand', () => {
    const selected = selectQuestions({
      count: 6,
      categories,
      questions: typedBank(),
      types: ['application'],
      random: () => 0.4,
    });
    expect(selected).toHaveLength(6);
    expect(selected.every((question) => question.type === 'application')).toBe(true);
  });

  test('keeps the style filter when a scarce difficulty falls back to mixed', () => {
    const questions = typedBank().map((question, index) => ({
      ...question,
      difficulty: (index < 2 ? 'easy' : 'moderate') as Difficulty,
    }));
    const selected = selectQuestions({
      count: 8,
      categories,
      questions,
      filter: { types: ['conceptual'], difficultyMode: 'easy' },
      random: () => 0.4,
    });
    expect(selected).toHaveLength(8);
    expect(selected.every((question) => question.type === 'conceptual')).toBe(true);
    expect(selected.some((question) => question.difficulty !== 'easy')).toBe(true);
  });

  test('rejects a style with too few questions instead of mixing in others', () => {
    const questions = typedBank()
      .filter((question) => question.type !== 'scenario')
      .slice(0, 6);
    expect(() =>
      selectQuestions({
        count: 8,
        categories,
        questions,
        filter: { types: ['scenario'] },
        random: () => 0.4,
      }),
    ).toThrow();
  });
});
