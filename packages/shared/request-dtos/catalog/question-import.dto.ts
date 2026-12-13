import { z } from 'zod';
import {
  defaultConceptSchema,
  optionalAnswerHintSchema,
  optionalExpectedAnswerSchema,
  optionalImportPosition10kSchema,
  optionalNullableCoerceIntSchema,
  optionalOptionsSchema,
  promptSchema,
} from '../../dtos';
import { refineQuestion } from '../../lib/validations/question-validation';
import {
  defaultDifficultyLevelSchema,
  defaultQuestionKindSchema,
  defaultQuestionTypeSchema,
} from '../literals.dto';

export const importQuestionDto = z
  .object({
    prompt: promptSchema,
    concept: defaultConceptSchema,
    difficulty: defaultDifficultyLevelSchema,
    type: defaultQuestionTypeSchema,
    questionKind: defaultQuestionKindSchema,
    expectedAnswer: optionalExpectedAnswerSchema,
    answerHint: optionalAnswerHintSchema,
    options: optionalOptionsSchema,
    correctOption: optionalNullableCoerceIntSchema,
    position: optionalImportPosition10kSchema,
  })
  .superRefine((input, ctx) => refineQuestion(input, ctx, true));

export const questionImportDto = importQuestionDto;

export type questionImportType = z.infer<typeof questionImportDto>;
export type importQuestionType = questionImportType;
