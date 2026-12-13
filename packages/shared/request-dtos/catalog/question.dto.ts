import { z } from 'zod';
import {
  answerHintSchema,
  conceptSchema,
  defaultBooleanQuerySchema,
  defaultConceptSchema,
  defaultPositionSchema,
  expectedAnswerSchema,
  idSchema,
  nullableOptionalOptionIndexSchema,
  optionalAnswerHintSchema,
  optionalExpectedAnswerSchema,
  optionalIdSchema,
  optionalOptionsSchema,
  optionIndexSchema,
  optionsSchema,
  positionSchema,
  promptSchema,
} from '../../dtos';
import { hasAtLeastOneField, requireAtLeastOne } from '../../lib/validations/core';
import { refineQuestion } from '../../lib/validations/question-validation';
import {
  DifficultyLevelSchema,
  defaultQuestionKindSchema,
  optionalDifficultyLevelSchema,
  optionalDifficultyModeSchema,
  optionalQuestionKindSchema,
  optionalQuestionTypeSchema,
  QuestionTypeSchema,
  questionKindsCsvSchema,
  questionTypesCsvSchema,
} from '../literals.dto';
import { paginationQueryDto } from './pagination-query.dto';

export const questionBaseDto = z.object({
  subjectId: idSchema,
  chapterId: idSchema,
  topicId: idSchema,
  prompt: promptSchema,
  concept: defaultConceptSchema,
  difficulty: DifficultyLevelSchema,
  type: QuestionTypeSchema,
  questionKind: defaultQuestionKindSchema,
  expectedAnswer: optionalExpectedAnswerSchema,
  answerHint: optionalAnswerHintSchema,
  options: optionalOptionsSchema,
  correctOption: nullableOptionalOptionIndexSchema,
  position: defaultPositionSchema,
});

export const questionCreateDto = questionBaseDto.superRefine((input, ctx) =>
  refineQuestion(input, ctx, true),
);

const questionUpdateFieldSchema = z.object({
  chapterId: optionalIdSchema,
  topicId: optionalIdSchema,
  prompt: promptSchema.optional(),
  concept: conceptSchema.optional(),
  difficulty: optionalDifficultyLevelSchema,
  type: optionalQuestionTypeSchema,
  questionKind: optionalQuestionKindSchema,
  expectedAnswer: expectedAnswerSchema.nullable().optional(),
  answerHint: answerHintSchema.nullable().optional(),
  options: optionsSchema.optional(),
  correctOption: optionIndexSchema.nullable().optional(),
  position: positionSchema.optional(),
});

export const questionUpdateDto = questionUpdateFieldSchema
  .superRefine((input, ctx) => refineQuestion(input, ctx, false))
  .refine(hasAtLeastOneField, 'Provide at least one field to update');

export const questionBulkDto = z.object({
  questions: z.array(questionCreateDto).min(1).max(1000),
});

export const questionListQueryDto = paginationQueryDto.extend({
  subjectId: optionalIdSchema,
  chapterId: optionalIdSchema,
  topicId: optionalIdSchema,
  types: questionTypesCsvSchema,
  questionKinds: questionKindsCsvSchema,
  difficultyMode: optionalDifficultyModeSchema,
  includeTotal: defaultBooleanQuerySchema,
});

export const questionBulkDeleteQueryDto = z
  .object({
    subjectId: optionalIdSchema,
    chapterId: optionalIdSchema,
    topicId: optionalIdSchema,
    confirm: z.literal('DELETE'),
  })
  .refine((v) => requireAtLeastOne(v, ['subjectId', 'chapterId', 'topicId']), {
    message: 'Select at least one filter (subjectId, chapterId, or topicId) before deleting MCQs.',
  });

export type questionCreateType = z.infer<typeof questionCreateDto>;
export type questionUpdateType = z.infer<typeof questionUpdateDto>;
export type questionBaseType = z.infer<typeof questionBaseDto>;
export type questionBulkType = z.infer<typeof questionBulkDto>;
export type questionListQueryType = z.infer<typeof questionListQueryDto>;
export type questionBulkDeleteQueryType = z.infer<typeof questionBulkDeleteQueryDto>;
