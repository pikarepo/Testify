import { z } from 'zod';
import { idSchema, optionalCsvListSchema, optionalIdSchema } from '../../dtos';
import { uniqueCsvList } from '../../lib/validations';

import {
  optionalDifficultyModeSchema,
  optionalQuestionTypeSchema,
  questionKindsCsvSchema,
  questionTypesCsvSchema,
} from '../literals.dto';

export const classroomSelectDto = z.object({
  semesterId: idSchema,
  classId: idSchema,
});

export const catalogQueryDto = z.object({
  semesterId: optionalIdSchema,
  classId: optionalIdSchema,
});

export const quizScopeQueryDto = z.object({
  subjectId: optionalIdSchema,
  chapterId: optionalIdSchema,
  topicIds: optionalCsvListSchema.refine(uniqueCsvList, 'topicIds must be unique'),
  midtermId: optionalIdSchema,
  questionKinds: questionKindsCsvSchema.refine(uniqueCsvList, 'questionKinds must be unique'),
  types: questionTypesCsvSchema.refine(uniqueCsvList, 'types must be unique'),

  type: optionalQuestionTypeSchema,
  difficultyMode: optionalDifficultyModeSchema,
});

export type classroomSelectType = z.infer<typeof classroomSelectDto>;
export type quizScopeType = z.infer<typeof quizScopeQueryDto>;
export type catalogQueryType = z.infer<typeof catalogQueryDto>;
export type quizScopeQueryType = z.infer<typeof quizScopeQueryDto>;
