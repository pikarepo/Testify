import { describe, expect, test } from 'bun:test';
import {
  ASSIGNMENT_TYPES,
  ATTEMPT_STATUSES,
  CONTENT_LINK_KINDS,
  DIFFICULTY_LEVELS,
  DIFFICULTY_MODES,
  GRADING_STATUSES,
  QUESTION_KINDS,
  QUESTION_TYPES,
} from '../../literals';
import {
  assignmentTypeSchema,
  attemptStatusSchema,
  contentLinkKindSchema,
  DifficultyLevelSchema,
  DifficultyModeSchema,
  defaultDifficultyLevelSchema,
  defaultDifficultyModeSchema,
  defaultQuestionKindSchema,
  defaultQuestionTypeSchema,
  GradingStatusSchema,
  QuestionKindSchema,
  QuestionTypeSchema,
  questionKindsSchema,
  questionTypesSchema,
} from '../../request-dtos/literals.dto';

describe('enum schemas built from the literal lists', () => {
  test('accept every listed value and reject unknown values', () => {
    const schemas = [
      QuestionKindSchema,
      QuestionTypeSchema,
      DifficultyLevelSchema,
      DifficultyModeSchema,
      GradingStatusSchema,
      attemptStatusSchema,
      assignmentTypeSchema,
      contentLinkKindSchema,
    ];
    const lists = [
      QUESTION_KINDS,
      QUESTION_TYPES,
      DIFFICULTY_LEVELS,
      DIFFICULTY_MODES,
      GRADING_STATUSES,
      ATTEMPT_STATUSES,
      ASSIGNMENT_TYPES,
      CONTENT_LINK_KINDS,
    ];
    schemas.forEach((schema, index) => {
      for (const value of lists[index] ?? []) {
        expect(schema.safeParse(value).success).toBe(true);
      }
      expect(schema.safeParse('not-a-value').success).toBe(false);
    });
  });

  test('default enum schemas fill in their documented defaults', () => {
    expect(defaultQuestionKindSchema.parse(undefined)).toBe('mcq');
    expect(defaultQuestionTypeSchema.parse(undefined)).toBe('conceptual');
    expect(defaultDifficultyLevelSchema.parse(undefined)).toBe('moderate');
    expect(defaultDifficultyModeSchema.parse(undefined)).toBe('mixed');
  });
});

describe('unique enum list schemas', () => {
  test('questionKindsSchema accepts each kind once and rejects duplicates', () => {
    expect(questionKindsSchema.parse(['mcq', 'short_answer'])).toEqual(['mcq', 'short_answer']);
    expect(questionKindsSchema.safeParse(['mcq', 'mcq']).success).toBe(false);
    expect(questionKindsSchema.safeParse(['essay']).success).toBe(false);
    expect(questionKindsSchema.parse(undefined)).toBeUndefined();
  });

  test('questionTypesSchema accepts up to five unique types', () => {
    expect(
      questionTypesSchema.parse(['conceptual', 'scenario', 'application', 'analytical', 'direct']),
    ).toEqual(['conceptual', 'scenario', 'application', 'analytical', 'direct']);
    expect(questionTypesSchema.safeParse(['scenario', 'scenario']).success).toBe(false);
  });
});
